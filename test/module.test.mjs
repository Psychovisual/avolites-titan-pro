// Drives the real module class against a mock Titan over HTTP, with Companion's IPC stubbed out.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { startMockTitan } from './mock-titan.mjs'

process.send ??= () => true
const { ModuleInstance } = await import('../dist/instance.js')

const context = { parseVariablesInString: async (text) => text }

async function setup({ groups = 'Looks: 37-40; Specials: 50, 51', reportActive = true, playbacks } = {}) {
	const titan = await startMockTitan({
		reportActive,
		playbacks: playbacks ?? [
			{ userNumber: 37, legend: 'Walk-in' },
			{ userNumber: 38, legend: 'Speech', active: true },
			{ userNumber: 39, legend: 'Video' },
			{ userNumber: 40, legend: 'Party' },
			{ userNumber: 50, legend: 'Spot L' },
			{ userNumber: 51, legend: 'Spot R' },
		],
	})
	const self = new ModuleInstance({ id: 'test', upgradeScripts: [], _isInstanceBaseProps: true })
	const seen = { actions: {}, feedbacks: {}, presets: {}, variables: {}, logs: [] }
	self.log = (level, message) => seen.logs.push([level, message])
	self.setActionDefinitions = (defs) => (seen.actions = defs)
	self.setFeedbackDefinitions = (defs) => (seen.feedbacks = defs)
	self.setPresetDefinitions = (defs) => (seen.presets = defs)
	self.setVariableDefinitions = () => undefined
	self.setVariableValues = (values) => Object.assign(seen.variables, values)
	self.checkFeedbacks = () => undefined
	self.updateStatus = (status, message) => (seen.status = [status, message])
	self.parseVariablesInString = async (text) => text
	await self.init({ host: '127.0.0.1', port: titan.port, pollInterval: 250, groups })
	const run = (id, options) => seen.actions[id].callback({ options }, context)
	const feedback = (id, options) => seen.feedbacks[id].callback({ options }, context)
	return { titan, self, seen, run, feedback, done: async () => (await self.destroy(), await titan.close()) }
}

const commands = (titan) =>
	titan.requests.map((r) =>
		`${r.path.replace('/titan/script/2/Playbacks/', '')} ${r.query.handle_userNumber ?? ''}`.trim(),
	)

test('connects, reads live state and builds group presets', async () => {
	const t = await setup()
	try {
		assert.equal(t.seen.status[0], 'ok')
		assert.equal(t.self.activeStateAvailable, true)
		assert.equal(t.self.isPlaybackActive('38'), true)
		assert.equal(t.seen.variables.group_looks_active, '38')
		assert.equal(t.seen.variables.group_looks_active_legend, 'Speech')
		assert.ok(t.seen.presets['group-looks-37'])
		assert.equal(t.seen.presets['group-looks-37'].style.text, 'Walk-in')
		assert.ok(t.seen.presets['group-specials-release'])
		assert.equal(await t.feedback('groupMemberActive', { group: 'looks', un: '38' }), true)
		assert.equal(await t.feedback('groupMemberActive', { group: 'looks', un: '37' }), false)
	} finally {
		await t.done()
	}
})

test('fire exclusively releases the live member, then fires, in one action', async () => {
	const t = await setup()
	try {
		t.titan.clear()
		await t.run('groupFireExclusive', {
			group: 'looks',
			un: '37',
			percentage: 100,
			ifActive: 'keep',
			scope: 'group',
			ft: 0,
			masterft: true,
			delay: 0,
		})
		assert.deepEqual(commands(t.titan), ['ReleasePlayback 38', 'FirePlaybackAtLevel 37'])
		const fire = t.titan.requests[1].query
		assert.equal(fire.level_level, '1')
		assert.equal(fire.alwaysRefire, 'false')
		// Feedback flips straight away, before the next poll.
		assert.equal(await t.feedback('groupMemberActive', { group: 'looks', un: '37' }), true)
		assert.equal(await t.feedback('groupMemberActive', { group: 'looks', un: '38' }), false)
		assert.equal(t.titan.state.get('37').active, true)
		assert.equal(t.titan.state.get('38').active, false)
		// Specials are untouched.
		assert.ok(!commands(t.titan).some((c) => c.endsWith(' 50') || c.endsWith(' 51')))
	} finally {
		await t.done()
	}
})

test('pressing the live one again keeps / refires / toggles as chosen', async () => {
	const t = await setup()
	try {
		const base = { group: 'looks', un: '38', percentage: 100, scope: 'group', ft: 0, masterft: true, delay: 0 }
		t.titan.clear()
		await t.run('groupFireExclusive', { ...base, ifActive: 'keep' })
		assert.deepEqual(commands(t.titan), [])
		await t.run('groupFireExclusive', { ...base, ifActive: 'refire' })
		assert.deepEqual(commands(t.titan), ['FirePlaybackAtLevel 38'])
		assert.equal(t.titan.requests[0].query.alwaysRefire, 'true')
		t.titan.clear()
		await t.run('groupFireExclusive', { ...base, ifActive: 'release' })
		assert.deepEqual(commands(t.titan), ['ReleasePlayback 38'])
		assert.equal(t.seen.variables.group_looks_active, '')
	} finally {
		await t.done()
	}
})

test('without live state from Titan, every other member is released', async () => {
	const t = await setup({ reportActive: false })
	try {
		assert.equal(t.self.activeStateAvailable, false)
		t.titan.clear()
		await t.run('groupFireExclusive', {
			group: 'looks',
			un: '39',
			percentage: 100,
			ifActive: 'keep',
			scope: 'group',
			ft: 2,
			masterft: false,
			delay: 0,
		})
		assert.deepEqual(commands(t.titan), [
			'ReleasePlayback 37',
			'ReleasePlayback 38',
			'ReleasePlayback 40',
			'FirePlaybackAtLevel 39',
		])
		assert.equal(t.titan.requests[0].query.fadeTime, '2')
		assert.equal(t.titan.requests[0].query.useMasterReleaseTime, 'false')
		// The module's own record still drives the buttons.
		assert.equal(await t.feedback('playbackActive', { un: '39' }), true)
	} finally {
		await t.done()
	}
})

test('"every playback" scope reproduces the old three-action button', async () => {
	const t = await setup()
	try {
		t.titan.clear()
		const started = Date.now()
		await t.run('groupFireExclusive', {
			group: 'looks',
			un: '37',
			percentage: 100,
			ifActive: 'keep',
			scope: 'all',
			ft: 0,
			masterft: true,
			delay: 50,
		})
		assert.ok(Date.now() - started >= 45)
		assert.deepEqual(commands(t.titan), ['ReleaseAllPlaybacks', 'FirePlaybackAtLevel 37'])
	} finally {
		await t.done()
	}
})

test('custom member lists and next/previous stepping', async () => {
	const t = await setup()
	try {
		t.titan.clear()
		await t.run('groupFireExclusive', {
			group: '__custom',
			members: '50-51',
			un: '51',
			percentage: 50,
			ifActive: 'keep',
			scope: 'group',
			ft: 0,
			masterft: true,
			delay: 0,
		})
		assert.deepEqual(commands(t.titan), ['FirePlaybackAtLevel 51'])
		assert.equal(t.titan.requests[0].query.level_level, '0.5')
		t.titan.clear()
		await t.run('groupStep', { group: 'looks', direction: 'next', percentage: 100, ft: 0, masterft: true })
		assert.deepEqual(commands(t.titan), ['ReleasePlayback 38', 'FirePlaybackAtLevel 39'])
		t.titan.clear()
		await t.run('groupStep', { group: 'looks', direction: 'previous', percentage: 100, ft: 0, masterft: true })
		assert.deepEqual(commands(t.titan), ['ReleasePlayback 39', 'FirePlaybackAtLevel 38'])
		t.titan.clear()
		await t.run('groupRelease', { group: 'looks', ft: 0, masterft: true })
		assert.deepEqual(commands(t.titan), [
			'ReleasePlayback 37',
			'ReleasePlayback 38',
			'ReleasePlayback 39',
			'ReleasePlayback 40',
		])
	} finally {
		await t.done()
	}
})

test('polls pick up changes made on the console', async () => {
	const t = await setup()
	try {
		t.titan.state.get('40').active = true
		t.titan.state.get('38').active = false
		await new Promise((resolve) => setTimeout(resolve, 700))
		assert.equal(t.seen.variables.group_looks_active, '40')
		assert.equal(await t.feedback('groupAnyActive', { group: 'looks' }), true)
		assert.equal(await t.feedback('groupAnyActive', { group: 'specials' }), false)
	} finally {
		await t.done()
	}
})

test('bad input is logged, nothing is sent', async () => {
	const t = await setup()
	try {
		t.titan.clear()
		await t.run('groupFireExclusive', {
			group: 'looks',
			un: 'abc',
			percentage: 100,
			ifActive: 'keep',
			scope: 'group',
			ft: 0,
			masterft: true,
			delay: 0,
		})
		await t.run('groupFireExclusive', {
			group: 'gone',
			un: '37',
			percentage: 100,
			ifActive: 'keep',
			scope: 'group',
			ft: 0,
			masterft: true,
			delay: 0,
		})
		assert.deepEqual(commands(t.titan), [])
		assert.equal(t.seen.logs.filter(([level]) => level === 'error').length, 2)
	} finally {
		await t.done()
	}
})

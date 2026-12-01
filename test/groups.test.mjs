import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseGroups, parseMembers, planExclusive, stepMember, normaliseUserNumber } from '../dist/groups.js'

test('parses groups with ranges, lists and new lines', () => {
	const { groups, errors } = parseGroups('Looks: 37-40; Specials: 50, 51 55\nLooks: 60')
	assert.deepEqual(errors, [])
	assert.deepEqual(groups, [
		{ id: 'looks', name: 'Looks', members: ['37', '38', '39', '40'] },
		{ id: 'specials', name: 'Specials', members: ['50', '51', '55'] },
		{ id: 'looks_2', name: 'Looks', members: ['60'] },
	])
})

test('reports bad entries without dropping good ones', () => {
	const { groups, errors } = parseGroups('Looks: 37, abc, 9-3; 42; Empty: ')
	assert.deepEqual(groups, [{ id: 'looks', name: 'Looks', members: ['37'] }])
	assert.equal(errors.length, 4)
})

test('normalises user numbers', () => {
	assert.equal(normaliseUserNumber('37.0'), '37')
	assert.equal(normaliseUserNumber(37), '37')
	assert.equal(normaliseUserNumber('1.5'), '1.5')
	assert.equal(normaliseUserNumber('0'), undefined)
	assert.equal(normaliseUserNumber('x'), undefined)
	assert.deepEqual(parseMembers('3,3,2').members, ['3', '2'])
})

const live = (set) => (un) => (set === null ? undefined : set.includes(un))

test('releases only live members when state is known', () => {
	assert.deepEqual(planExclusive({ target: '2', members: ['1', '2', '3'], isActive: live(['3']), ifActive: 'keep' }), {
		release: ['3'],
		fire: true,
		refire: false,
	})
})

test('releases every other member when state is unknown', () => {
	assert.deepEqual(planExclusive({ target: '2', members: ['1', '2', '3'], isActive: live(null), ifActive: 'keep' }), {
		release: ['1', '3'],
		fire: true,
		refire: false,
	})
})

test('already-live policies', () => {
	const base = { target: '2', members: ['1', '2'], isActive: live(['2']) }
	assert.deepEqual(planExclusive({ ...base, ifActive: 'keep' }), { release: [], fire: false, refire: false })
	assert.deepEqual(planExclusive({ ...base, ifActive: 'refire' }), { release: [], fire: true, refire: true })
	assert.deepEqual(planExclusive({ ...base, ifActive: 'release' }), { release: ['2'], fire: false, refire: false })
})

test('steps through a group and wraps', () => {
	const members = ['1', '2', '3']
	assert.equal(stepMember(members, live([]), 1), '1')
	assert.equal(stepMember(members, live([]), -1), '3')
	assert.equal(stepMember(members, live(['3']), 1), '1')
	assert.equal(stepMember(members, live(['1']), -1), '3')
})

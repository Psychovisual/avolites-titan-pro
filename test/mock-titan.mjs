// A tiny stand-in for the Titan WebAPI: enough to check what the module sends and how it reads state.
import http from 'node:http'

export async function startMockTitan({ playbacks, reportActive = true }) {
	const state = new Map(playbacks.map((p) => [String(p.userNumber), { ...p, active: !!p.active }]))
	const requests = []
	const server = http.createServer((req, res) => {
		const url = new URL(req.url, 'http://x')
		const path = url.pathname
		if (!path.startsWith('/titan/script/')) {
			// polls are not interesting for command assertions
		} else requests.push({ path, query: Object.fromEntries(url.searchParams) })
		const json = (body) => {
			res.setHeader('content-type', 'application/json')
			res.end(JSON.stringify(body))
		}
		if (path === '/titan/get/2/System/SoftwareVersion') return json('19.0')
		if (path.startsWith('/titan/get/2/')) return json(false)
		if (path === '/titan/handles') {
			return json(
				[...state.values()].map((p) => ({
					handleLocation: { group: 'PlaybackWindow', index: Number(p.userNumber), page: 0 },
					titanId: 1000 + Number(p.userNumber),
					type: 'playbackHandle',
					legend: p.legend,
					userNumber: { hashCode: String(p.userNumber), userNumbers: [Number(p.userNumber)] },
					...(reportActive ? { active: p.active } : {}),
				})),
			)
		}
		const un = url.searchParams.get('handle_userNumber')
		if (path === '/titan/script/2/Playbacks/FirePlaybackAtLevel' || path === '/titan/script/2/Playbacks/PlayPlayback') {
			if (state.has(un)) state.get(un).active = Number(url.searchParams.get('level_level')) > 0
		} else if (path === '/titan/script/2/Playbacks/ReleasePlayback') {
			if (state.has(un)) state.get(un).active = false
		} else if (path === '/titan/script/2/Playbacks/ReleaseAllPlaybacks') {
			for (const p of state.values()) p.active = false
		}
		res.end('')
	})
	await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
	return {
		port: server.address().port,
		state,
		requests,
		clear: () => requests.splice(0),
		close: () => new Promise((resolve) => server.close(resolve)),
	}
}

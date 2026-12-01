export class TitanClient {
	private readonly controller = new AbortController()
	private queue: Promise<unknown> = Promise.resolve()

	constructor(
		private readonly host: string,
		private readonly port: number,
		private readonly timeout = 5000,
		private readonly fetcher: typeof fetch = fetch,
	) {}

	private async wait(ms: number): Promise<void> {
		this.controller.signal.throwIfAborted()
		await new Promise<void>((resolve) => setTimeout(resolve, ms))
		this.controller.signal.throwIfAborted()
	}

	abort(): void {
		this.controller.abort()
	}

	private async request<T>(path: string, consume: (response: Response) => Promise<T>, absolute = false): Promise<T> {
		this.controller.signal.throwIfAborted()
		const request = new AbortController()
		const abort = (): void => request.abort(this.controller.signal.reason)
		this.controller.signal.addEventListener('abort', abort, { once: true })
		const timer = setTimeout(
			() => request.abort(new DOMException('Titan request timed out', 'TimeoutError')),
			this.timeout,
		)
		try {
			const response = await this.fetcher(absolute ? path : `http://${this.host}:${this.port}/titan/${path}`, {
				signal: request.signal,
			})
			if (!response.ok) {
				await response.body?.cancel()
				throw new Error(`Titan HTTP ${response.status}`)
			}
			return await consume(response)
		} finally {
			clearTimeout(timer)
			this.controller.signal.removeEventListener('abort', abort)
		}
	}

	async read(path: string): Promise<unknown> {
		return this.request(path, async (response) => response.json())
	}

	async image(url: string): Promise<string> {
		return this.request(url, async (response) => Buffer.from(await response.arrayBuffer()).toString('base64'), true)
	}

	// Keep multi-step actions together; never retry a command which may have fired.
	// A number in the list is a pause in milliseconds between two commands.
	async commands(steps: (string | number)[]): Promise<void> {
		const next = this.queue.then(async () => {
			for (const step of steps) {
				if (typeof step === 'number') {
					if (step > 0) await this.wait(step)
					continue
				}
				await this.request(step, async (response) => response.text())
			}
		})
		this.queue = next.catch(() => undefined)
		return next
	}
}

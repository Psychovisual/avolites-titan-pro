import { InstanceBase, InstanceStatus, type SomeCompanionConfigField } from '@companion-module/base'
import { DEFAULT_POLL_INTERVAL, GetConfigFields, type ModuleConfig } from './config.js'
import { UpdateVariableDefinitions, groupVariableValues } from './variables.js'
import { UpdateActions } from './actions.js'
import { UpdateFeedbacks } from './feedbacks.js'
import { type Handle } from './Interfaces/Handle.js'
import { UpdatePresets } from './presets.js'
import { TitanClient } from './api/client.js'
import { scriptPath } from './api/commands.js'
import { booleanProperties, readBoolean, readHandleActive, type BooleanState } from './state.js'
import { normaliseUserNumber, parseGroups, planExclusive, type ActivePolicy, type PlaybackGroup } from './groups.js'

export interface PlaybackInfo {
	titanId: number
	legend: string
	active?: boolean
}

export interface ReleaseOptions {
	fadeTime: number
	useMasterReleaseTime: boolean
}

export interface ExclusiveOptions extends ReleaseOptions {
	target: string
	members: string[]
	level: number
	ifActive: ActivePolicy
	/** 'group' releases the other members; 'all' releases every playback on the console first. */
	scope: 'group' | 'all'
	delay: number
}

// An optimistic state set by our own command wins over polls that started before it was sent.
interface Override {
	active: boolean
	at: number
}

export class ModuleInstance extends InstanceBase<ModuleConfig> {
	config!: ModuleConfig
	handles: Handle[] = []
	imageList: Record<string, string> = {}
	state: BooleanState = {}
	connected = false
	softwareVersion = ''
	pollInterval: NodeJS.Timeout | null = null
	groups: PlaybackGroup[] = []
	playbacks = new Map<string, PlaybackInfo>()
	/** True once Titan has reported a live/not-live state for at least one handle. */
	activeStateAvailable = false
	private overrides = new Map<string, Override>()
	private client?: TitanClient
	private icons = new Map<string, { data: string; expires: number }>()

	async init(config: ModuleConfig): Promise<void> {
		this.config = config
		this.loadGroups()
		this.updateActions()
		this.updateFeedbacks()
		this.updateVariableDefinitions()
		await this.configUpdated(config)
	}

	async destroy(): Promise<void> {
		this.stop()
	}

	private stop(): void {
		if (this.pollInterval) clearTimeout(this.pollInterval)
		this.pollInterval = null
		this.client?.abort()
		this.client = undefined
	}

	private loadGroups(): void {
		const { groups, errors } = parseGroups(this.config?.groups)
		this.groups = groups
		for (const error of errors) this.log('warn', `Playback groups: ${error}`)
	}

	getGroup(id: unknown): PlaybackGroup | undefined {
		return this.groups.find((group) => group.id === id)
	}

	/** Live state of a playback, or undefined if Titan has not told us. */
	isPlaybackActive(userNumber: string): boolean | undefined {
		const override = this.overrides.get(userNumber)
		if (override) return override.active
		return this.playbacks.get(userNumber)?.active
	}

	playbackLegend(userNumber: string): string {
		return this.playbacks.get(userNumber)?.legend ?? ''
	}

	private publishState(): void {
		this.setVariableValues({
			connected: this.connected ? 1 : 0,
			software_version: this.softwareVersion,
			...Object.fromEntries(
				Object.keys(booleanProperties).map((key) => [
					key,
					this.state[key as keyof BooleanState] === undefined
						? 'unknown'
						: this.state[key as keyof BooleanState]
							? 1
							: 0,
				]),
			),
			...groupVariableValues(this),
		})
		this.checkFeedbacks()
	}

	private invalidate(): void {
		this.connected = false
		this.state = {}
		this.softwareVersion = ''
		this.imageList = {}
		this.handles = []
		this.playbacks.clear()
		this.overrides.clear()
		this.activeStateAvailable = false
		this.icons.clear()
		this.updatePresets()
		this.publishState()
	}

	async configUpdated(config: ModuleConfig): Promise<void> {
		this.stop()
		this.config = config
		this.loadGroups()
		this.updateActions()
		this.updateFeedbacks()
		this.updateVariableDefinitions()
		this.invalidate()
		if (!config.host?.trim()) {
			this.updateStatus(InstanceStatus.BadConfig, 'Enter a target IP address')
			return
		}
		const client = new TitanClient(config.host.trim(), config.port)
		this.client = client
		this.updateStatus(InstanceStatus.Connecting)
		await this.refresh(client)
	}

	getConfigFields(): SomeCompanionConfigField[] {
		return GetConfigFields()
	}
	updateActions(): void {
		UpdateActions(this)
	}
	updateFeedbacks(): void {
		UpdateFeedbacks(this)
	}
	updatePresets(): void {
		UpdatePresets(this)
	}
	updateVariableDefinitions(): void {
		UpdateVariableDefinitions(this)
	}

	async sendCommands(steps: (string | number)[]): Promise<boolean> {
		const client = this.client
		if (!client) return false
		try {
			await client.commands(steps)
			return this.client === client
		} catch (error) {
			if (this.client === client) {
				this.log('error', error instanceof Error ? error.message : String(error))
				this.invalidate()
				this.updateStatus(InstanceStatus.ConnectionFailure, 'Command failed; see log')
			}
			return false
		}
	}

	async sendCommand(path: string): Promise<boolean> {
		return this.sendCommands([path])
	}

	/** Record what our own command did, so buttons update before the next poll. */
	markPlaybacks(changes: Record<string, boolean>): void {
		const at = Date.now()
		for (const [userNumber, active] of Object.entries(changes)) this.overrides.set(userNumber, { active, at })
		this.setVariableValues(groupVariableValues(this))
		this.checkFeedbacks('playbackActive', 'groupMemberActive', 'groupAnyActive')
	}

	firePath(userNumber: string, level: number, refire: boolean): string {
		return scriptPath('Playbacks.FirePlaybackAtLevel', {
			handle_userNumber: userNumber,
			level_level: level,
			alwaysRefire: refire,
		})
	}

	releasePath(userNumber: string, options: ReleaseOptions): string {
		return scriptPath('Playbacks.ReleasePlayback', {
			handle_userNumber: userNumber,
			fadeTime: options.fadeTime,
			useMasterReleaseTime: options.useMasterReleaseTime,
		})
	}

	async releasePlaybacks(userNumbers: string[], options: ReleaseOptions): Promise<void> {
		if (!userNumbers.length) return
		const sent = await this.sendCommands(userNumbers.map((userNumber) => this.releasePath(userNumber, options)))
		if (sent) this.markPlaybacks(Object.fromEntries(userNumbers.map((userNumber) => [userNumber, false])))
	}

	/** Fire one playback and release the others in its group, as a single uninterrupted sequence. */
	async fireExclusive(options: ExclusiveOptions): Promise<void> {
		const target = normaliseUserNumber(options.target)
		if (!target) throw new Error(`"${options.target}" is not a valid user number`)
		const members = options.members.includes(target) ? options.members : [...options.members, target]
		const steps: (string | number)[] = []
		const changes: Record<string, boolean> = {}

		if (options.scope === 'all') {
			steps.push(
				scriptPath('Playbacks.ReleaseAllPlaybacks', {
					fadeTime: options.fadeTime,
					useMasterReleaseTime: options.useMasterReleaseTime,
				}),
			)
			for (const userNumber of this.playbacks.keys()) changes[userNumber] = false
			for (const member of members) changes[member] = false
			if (options.delay > 0) steps.push(options.delay)
			steps.push(this.firePath(target, options.level, true))
			changes[target] = options.level > 0
		} else {
			// With live state from Titan only the members that are up get released; otherwise all of them are.
			const plan = planExclusive({
				target,
				members,
				isActive: (userNumber) => (this.activeStateAvailable ? this.isPlaybackActive(userNumber) : undefined),
				ifActive: options.ifActive,
			})
			for (const userNumber of plan.release) {
				steps.push(this.releasePath(userNumber, options))
				changes[userNumber] = false
			}
			if (plan.fire) {
				if (plan.release.length && options.delay > 0) steps.push(options.delay)
				steps.push(this.firePath(target, options.level, plan.refire))
				changes[target] = options.level > 0
			}
		}
		if (await this.sendCommands(steps)) this.markPlaybacks(changes)
	}

	private readPlaybacks(handles: Handle[]): { playbacks: Map<string, PlaybackInfo>; reported: boolean } {
		const playbacks = new Map<string, PlaybackInfo>()
		let reported = false
		for (const handle of handles) {
			const active = readHandleActive(handle)
			if (active !== undefined) reported = true
			const numbers = new Set<string>()
			const hash = normaliseUserNumber(handle.userNumber.hashCode)
			if (hash) numbers.add(hash)
			for (const n of handle.userNumber.userNumbers ?? []) {
				const value = normaliseUserNumber(n)
				if (value) numbers.add(value)
			}
			for (const userNumber of numbers) {
				const existing = playbacks.get(userNumber)
				// The same playback can sit on several handles (fader and button); live on any means live.
				playbacks.set(userNumber, {
					titanId: existing?.titanId ?? handle.titanId,
					legend: existing?.legend || handle.legend,
					active: existing?.active === true || active === true ? true : (active ?? existing?.active),
				})
			}
		}
		return { playbacks, reported }
	}

	private async refresh(client: TitanClient): Promise<void> {
		const startedAt = Date.now()
		try {
			const version = await client.read('get/2/System/SoftwareVersion')
			const response = await client.read('handles')
			if (!Array.isArray(response)) throw new Error('Invalid Titan handles response')
			const handles = response.filter((value: unknown): value is Handle => {
				if (!value || typeof value !== 'object') return false
				const handle = value as Partial<Handle>
				return (
					typeof handle.titanId === 'number' &&
					typeof handle.legend === 'string' &&
					typeof handle.type === 'string' &&
					!!handle.userNumber &&
					['string', 'number'].includes(typeof handle.userNumber.hashCode)
				)
			})
			const state: BooleanState = {}
			for (const [key, property] of Object.entries(booleanProperties)) {
				try {
					state[key as keyof BooleanState] = readBoolean(
						await client.read(`get/2/${property.member.replaceAll('.', '/')}`),
					)
				} catch {
					// An unavailable property is unknown, not a false state or a desk disconnect.
				}
			}
			if (this.client !== client) return
			const handlesChanged = JSON.stringify(this.handles.map(presetKey)) !== JSON.stringify(handles.map(presetKey))
			this.handles = handles
			const { playbacks, reported } = this.readPlaybacks(handles)
			this.playbacks = playbacks
			if (reported && !this.activeStateAvailable) this.log('info', 'Titan reports playback live states')
			this.activeStateAvailable = reported
			// Once Titan reports live states, overrides older than this poll are reflected by the console itself.
			// Without live states, our own commands remain the only record of what is up.
			if (reported) {
				for (const [userNumber, override] of this.overrides) {
					if (override.at < startedAt) this.overrides.delete(userNumber)
				}
			}
			this.state = state
			this.softwareVersion = typeof version === 'string' || typeof version === 'number' ? String(version) : ''
			this.connected = true
			if (handlesChanged) this.updatePresets()
			this.updateStatus(InstanceStatus.Ok)
			this.publishState()
			const images: Record<string, string> = {}
			const icons = new Map<string, { data: string; expires: number }>()
			for (const handle of handles) {
				if (typeof handle.icon !== 'string' || !handle.icon) continue
				try {
					let icon = icons.get(handle.icon) ?? this.icons.get(handle.icon)
					if (!icon || icon.expires <= Date.now())
						icon = { data: await client.image(handle.icon), expires: Date.now() + 30000 }
					icons.set(handle.icon, icon)
					images[String(handle.userNumber.hashCode)] = icon.data
				} catch {
					// One broken picture must not prevent state updates for the whole desk.
				}
			}
			if (this.client !== client) return
			this.icons = icons
			this.imageList = images
			this.checkFeedbacks('image')
		} catch (error) {
			if (this.client !== client) return
			this.invalidate()
			this.updateStatus(InstanceStatus.ConnectionFailure, error instanceof Error ? error.message : String(error))
		} finally {
			if (this.client === client) {
				// Schedule after completion so slow requests cannot overlap the next poll.
				const interval = Math.max(250, Number(this.config.pollInterval) || DEFAULT_POLL_INTERVAL)
				this.pollInterval = setTimeout(() => {
					void this.refresh(client)
				}, interval)
			}
		}
	}
}

// Presets only depend on these fields; ignoring live state avoids rebuilding presets on every poll.
function presetKey(handle: Handle): unknown[] {
	return [handle.titanId, handle.type, handle.legend, handle.userNumber?.hashCode]
}

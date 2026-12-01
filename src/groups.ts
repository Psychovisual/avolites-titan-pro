// Playback groups: named sets of playbacks (by user number) where only one should be live at a time.
// Titan's WebAPI has no "interlock" concept for playbacks, so the module keeps the membership and does
// the releasing itself.

export interface PlaybackGroup {
	/** Stable identifier derived from the name, used in action options, feedbacks and variable names. */
	id: string
	name: string
	/** Normalised user numbers, in the order they were listed. */
	members: string[]
}

export interface ParseResult {
	groups: PlaybackGroup[]
	errors: string[]
}

const MAX_RANGE = 500

/** Canonical text form of a user number, so "37", "37.0" and 37 all compare equal. */
export function normaliseUserNumber(value: unknown): string | undefined {
	if (typeof value !== 'string' && typeof value !== 'number') return undefined
	const text = String(value).trim()
	if (!/^\d+(?:\.\d+)?$/.test(text)) return undefined
	const number = Number(text)
	if (!Number.isFinite(number) || number <= 0) return undefined
	return String(number)
}

export function slugify(name: string): string {
	return (
		name
			.toLowerCase()
			.replace(/[^a-z0-9]+/g, '_')
			.replace(/^_+|_+$/g, '') || 'group'
	)
}

/**
 * Parse a member list such as "37, 38, 40-42" into normalised user numbers.
 * Duplicates are dropped; order is kept.
 */
export function parseMembers(text: string): { members: string[]; errors: string[] } {
	const members: string[] = []
	const errors: string[] = []
	for (const raw of text.split(/[,\s]+/)) {
		const part = raw.trim()
		if (!part) continue
		const range = /^(\d+)\s*-\s*(\d+)$/.exec(part)
		if (range) {
			const from = Number(range[1])
			const to = Number(range[2])
			if (from <= 0 || to < from || to - from >= MAX_RANGE) {
				errors.push(`Invalid range "${part}"`)
				continue
			}
			for (let n = from; n <= to; n++) members.push(String(n))
			continue
		}
		const single = normaliseUserNumber(part)
		if (single) members.push(single)
		else errors.push(`Invalid user number "${part}"`)
	}
	return { members: [...new Set(members)], errors }
}

/**
 * Parse the module's group setting. Groups are separated by ";" or new lines, each written as
 * "Name: members", for example "Looks: 37-42; Specials: 50, 51".
 */
export function parseGroups(text: string | undefined): ParseResult {
	const groups: PlaybackGroup[] = []
	const errors: string[] = []
	const ids = new Set<string>()
	for (const chunk of (text ?? '').split(/[;\n\r]+/)) {
		const entry = chunk.trim()
		if (!entry) continue
		const colon = entry.indexOf(':')
		if (colon <= 0) {
			errors.push(`Group "${entry}" needs a name, for example "Looks: 37-42"`)
			continue
		}
		const name = entry.slice(0, colon).trim()
		const parsed = parseMembers(entry.slice(colon + 1))
		errors.push(...parsed.errors.map((error) => `${name}: ${error}`))
		if (!parsed.members.length) {
			errors.push(`${name}: no playbacks listed`)
			continue
		}
		let id = slugify(name)
		for (let i = 2; ids.has(id); i++) id = `${slugify(name)}_${i}`
		ids.add(id)
		groups.push({ id, name, members: parsed.members })
	}
	return { groups, errors }
}

export type ActivePolicy = 'refire' | 'keep' | 'release'

export interface ExclusivePlanInput {
	target: string
	members: string[]
	/** Active state per user number; undefined when the console has not reported it. */
	isActive: (userNumber: string) => boolean | undefined
	ifActive: ActivePolicy
}

export interface ExclusivePlan {
	release: string[]
	fire: boolean
	/** Fire with Titan's "always refire" flag (restart the playback from the top). */
	refire: boolean
}

/**
 * Work out what to send for "fire this playback, and release the rest of its group".
 * Members whose state is unknown are released too, so the result never leaves two looks up.
 */
export function planExclusive({ target, members, isActive, ifActive }: ExclusivePlanInput): ExclusivePlan {
	const targetActive = isActive(target) === true
	const others = members.filter((member) => member !== target && isActive(member) !== false)
	if (targetActive && ifActive === 'release') return { release: [target, ...others], fire: false, refire: false }
	if (targetActive && ifActive === 'keep') return { release: others, fire: false, refire: false }
	return { release: others, fire: true, refire: ifActive === 'refire' }
}

/** Pick the member after (or before) the one that is live, wrapping round; the first one if none is live. */
export function stepMember(
	members: string[],
	isActive: (userNumber: string) => boolean | undefined,
	delta: number,
): string {
	if (!members.length) throw new Error('The group has no playbacks')
	const current = members.findIndex((member) => isActive(member) === true)
	if (current < 0) return delta < 0 ? members[members.length - 1] : members[0]
	return members[(((current + delta) % members.length) + members.length) % members.length]
}

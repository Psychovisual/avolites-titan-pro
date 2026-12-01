export const booleanProperties = {
	blackout: { member: 'Masters.IsDeskBlackedOut', name: 'Desk blackout' },
	blind: { member: 'Programmer.BlindActive', name: 'Programmer blind mode' },
	highlight: { member: 'Programmer.Editor.Fixtures.Highlight', name: 'Fixture Highlight' },
} as const

export type BooleanState = Partial<Record<keyof typeof booleanProperties, boolean>>

// Do not turn an error envelope or the string "false" into a truthy feedback.
export function readBoolean(value: unknown): boolean | undefined {
	return typeof value === 'boolean' ? value : undefined
}

// Titan has reported the live state of a handle under several spellings across versions
// ("Active" in the v10 API, "active" in later ones, sometimes inside "properties").
export function readHandleActive(handle: unknown): boolean | undefined {
	if (!handle || typeof handle !== 'object') return undefined
	const record = handle as Record<string, unknown>
	for (const key of ['active', 'Active', 'isActive', 'IsActive']) {
		const value = readBoolean(record[key])
		if (value !== undefined) return value
		if (record[key] === 'True' || record[key] === 'true') return true
		if (record[key] === 'False' || record[key] === 'false') return false
	}
	if (Array.isArray(record.properties)) {
		for (const property of record.properties as unknown[]) {
			if (!property || typeof property !== 'object') continue
			const { Key, Value } = property as { Key?: unknown; Value?: unknown }
			if (typeof Key !== 'string' || !/^(is)?active$/i.test(Key)) continue
			if (typeof Value === 'boolean') return Value
			if (typeof Value === 'string' && /^(true|false)$/i.test(Value)) return Value.toLowerCase() === 'true'
		}
	}
	return undefined
}

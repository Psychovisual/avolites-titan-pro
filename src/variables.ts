import type { CompanionVariableValues } from '@companion-module/base'
import type { ModuleInstance } from './main.js'
import { booleanProperties } from './state.js'

export function UpdateVariableDefinitions(self: ModuleInstance): void {
	self.setVariableDefinitions([
		{ variableId: 'connected', name: 'Connected (1/0)' },
		{ variableId: 'software_version', name: 'Titan software version' },
		...Object.entries(booleanProperties).map(([variableId, property]) => ({
			variableId,
			name: `${property.name} (1/0/unknown)`,
		})),
		...self.groups.flatMap((group) => [
			{ variableId: `group_${group.id}_active`, name: `${group.name}: user number of the live playback` },
			{ variableId: `group_${group.id}_active_legend`, name: `${group.name}: legend of the live playback` },
			{ variableId: `group_${group.id}_active_count`, name: `${group.name}: number of live playbacks` },
		]),
	])
}

export function groupVariableValues(self: ModuleInstance): CompanionVariableValues {
	const values: CompanionVariableValues = {}
	for (const group of self.groups) {
		const live = group.members.filter((member) => self.isPlaybackActive(member) === true)
		values[`group_${group.id}_active`] = live.join(',')
		values[`group_${group.id}_active_legend`] = live.map((member) => self.playbackLegend(member)).join(', ')
		values[`group_${group.id}_active_count`] = live.length
	}
	return values
}

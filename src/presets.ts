import type { ModuleInstance } from './main.js'
import { combineRgb, CompanionPresetDefinitions } from '@companion-module/base'

export function UpdatePresets(self: ModuleInstance): void {
	const presets: CompanionPresetDefinitions = {}
	const common = [
		{ id: 'clear', text: 'CLEAR', actionId: 'programmerClear', options: {} },
		{ id: 'locate', text: 'LOCATE', actionId: 'fixtureLocate', options: {} },
		{ id: 'full', text: 'INTENSITY FULL', actionId: 'fixtureDimmer', options: { level: 100 } },
		{ id: 'zero', text: 'INTENSITY ZERO', actionId: 'fixtureDimmer', options: { level: 0 } },
		{ id: 'next', text: 'NEXT FIXTURE', actionId: 'fixturePattern', options: { operation: 'PatternNext' } },
		{ id: 'previous', text: 'PREV FIXTURE', actionId: 'fixturePattern', options: { operation: 'PatternPrevious' } },
		{ id: 'highlight', text: 'HIGHLIGHT', actionId: 'fixtureHighlight', options: {}, feedback: 'highlight' },
		{ id: 'blind', text: 'BLIND', actionId: 'programmerBlind', options: { enabled: true }, feedback: 'blind' },
		{ id: 'live', text: 'LIVE', actionId: 'programmerBlind', options: { enabled: false } },
		{ id: 'save', text: 'AUTOSAVE', actionId: 'showAutosave', options: {} },
	]
	for (const preset of common) {
		presets[`common-${preset.id}`] = {
			type: 'button',
			category: 'Common console controls',
			name: preset.text,
			style: { text: preset.text, size: 'auto', color: combineRgb(255, 255, 255), bgcolor: combineRgb(0, 0, 0) },
			steps: [{ down: [{ actionId: preset.actionId, options: preset.options }], up: [] }],
			feedbacks: preset.feedback
				? [{ feedbackId: preset.feedback, options: { active: true }, style: { bgcolor: combineRgb(180, 0, 0) } }]
				: [],
		}
	}

	if (self.handles) {
		for (const handle of self.handles) {
			switch (handle.type) {
				case 'cueListHandle':
					presets[`cueListGo-${handle.titanId}`] = {
						style: {
							text: `${handle.legend} GO`,
							size: 'auto',
							color: combineRgb(255, 255, 255),
							bgcolor: combineRgb(255, 0, 0),
						},
						feedbacks: [],
						type: 'button',
						category: 'CueList GO',
						name: `${handle.legend} GO`,
						options: {},
						steps: [
							{
								down: [
									{
										actionId: 'cuelistGo',
										options: {
											un: handle.userNumber.hashCode,
											cuelistaction: 'Play',
										},
									},
								],
								up: [],
							},
						],
					}

					presets[`cueListBack-${handle.titanId}`] = {
						style: {
							text: `${handle.legend} BACK`,
							size: 'auto',
							color: combineRgb(255, 255, 255),
							bgcolor: combineRgb(255, 0, 0),
						},
						feedbacks: [],
						type: 'button',
						category: 'CueList BACK',
						name: `${handle.legend} BACK`,
						options: {},
						steps: [
							{
								down: [
									{
										actionId: 'cuelistGo',
										options: {
											un: handle.userNumber.hashCode,
											cuelistaction: 'GoBack',
										},
									},
								],
								up: [],
							},
						],
					}
					break
			}
		}
	}

	for (const group of self.groups) {
		const category = `Group: ${group.name}`
		for (const member of group.members) {
			const legend = self.playbackLegend(member)
			const text = legend ? `${legend}` : `${group.name}\n${member}`
			presets[`group-${group.id}-${member}`] = {
				type: 'button',
				category,
				name: `${group.name}: fire ${member} exclusively`,
				style: { text, size: 'auto', color: combineRgb(255, 255, 255), bgcolor: combineRgb(0, 0, 0) },
				steps: [
					{
						down: [
							{
								actionId: 'groupFireExclusive',
								options: {
									group: group.id,
									members: '',
									un: member,
									percentage: 100,
									ifActive: 'keep',
									scope: 'group',
									ft: 0,
									masterft: true,
									delay: 0,
								},
							},
						],
						up: [],
					},
				],
				feedbacks: [
					{
						feedbackId: 'groupMemberActive',
						options: { group: group.id, un: member },
						style: { color: combineRgb(0, 0, 0), bgcolor: combineRgb(0, 204, 0) },
					},
				],
			}
		}
		const steps: [string, string, string][] = [
			['previous', 'PREV', 'previous'],
			['next', 'NEXT', 'next'],
		]
		for (const [id, label, direction] of steps) {
			presets[`group-${group.id}-${id}`] = {
				type: 'button',
				category,
				name: `${group.name}: ${direction}`,
				style: {
					text: `${group.name}\n${label}`,
					size: 'auto',
					color: combineRgb(255, 255, 255),
					bgcolor: combineRgb(40, 40, 40),
				},
				steps: [
					{
						down: [
							{
								actionId: 'groupStep',
								options: { group: group.id, members: '', direction, percentage: 100, ft: 0, masterft: true },
							},
						],
						up: [],
					},
				],
				feedbacks: [],
			}
		}
		presets[`group-${group.id}-release`] = {
			type: 'button',
			category,
			name: `${group.name}: release all`,
			style: {
				text: `${group.name}\\nOFF`,
				size: 'auto',
				color: combineRgb(255, 255, 255),
				bgcolor: combineRgb(100, 0, 0),
			},
			steps: [
				{
					down: [{ actionId: 'groupRelease', options: { group: group.id, members: '', ft: 0, masterft: true } }],
					up: [],
				},
			],
			feedbacks: [
				{
					feedbackId: 'groupAnyActive',
					options: { group: group.id },
					style: { color: combineRgb(255, 255, 255), bgcolor: combineRgb(204, 0, 0) },
				},
			],
		}
	}

	self.setPresetDefinitions(presets)
}

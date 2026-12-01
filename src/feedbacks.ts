import type { ModuleInstance } from './main.js'
import { USERNUMBER } from './fields.js'
import {
	combineRgb,
	type CompanionFeedbackDefinitions,
	type SomeCompanionFeedbackInputField,
} from '@companion-module/base'
import { booleanProperties } from './state.js'
import { normaliseUserNumber } from './groups.js'

const LIVE_STYLE = { color: combineRgb(0, 0, 0), bgcolor: combineRgb(0, 204, 0) }

export function UpdateFeedbacks(self: ModuleInstance): void {
	const states: CompanionFeedbackDefinitions = {}
	for (const [id, property] of Object.entries(booleanProperties)) {
		states[id] = {
			type: 'boolean',
			name: property.name,
			description: 'Uses the state reported by Titan, refreshed at the interval set in the module settings.',
			defaultStyle: { color: combineRgb(255, 255, 255), bgcolor: combineRgb(180, 0, 0) },
			options: [{ type: 'checkbox', id: 'active', label: 'Active (unchecked = inactive)', default: true }],
			callback: (feedback) =>
				self.connected &&
				self.state[id as keyof typeof self.state] !== undefined &&
				self.state[id as keyof typeof self.state] === (feedback.options.active ?? true),
		}
	}

	const groupChoices = self.groups.map((group) => ({
		id: group.id,
		label: `${group.name} (${group.members.join(', ')})`,
	}))
	const groupField: SomeCompanionFeedbackInputField = {
		type: 'dropdown',
		id: 'group',
		label: 'Group',
		default: groupChoices[0]?.id ?? '',
		choices: groupChoices,
	}
	const userNumberField: SomeCompanionFeedbackInputField = {
		type: 'textinput',
		id: 'un',
		label: 'User number',
		default: '1',
		useVariables: true,
	}

	self.setFeedbackDefinitions({
		...states,
		playbackActive: {
			type: 'boolean',
			name: 'Playback is live',
			description: 'True while the playback with this user number is up on the console.',
			defaultStyle: LIVE_STYLE,
			options: [userNumberField],
			callback: async (feedback, context) => {
				const userNumber = normaliseUserNumber(await context.parseVariablesInString(String(feedback.options.un ?? '')))
				return !!userNumber && self.isPlaybackActive(userNumber) === true
			},
		},
		groupMemberActive: {
			type: 'boolean',
			name: 'Group: this playback is the live one',
			description: 'True while this playback is up in the chosen group. Use it on the buttons of a group.',
			defaultStyle: LIVE_STYLE,
			options: [groupField, userNumberField],
			callback: async (feedback, context) => {
				const group = self.getGroup(feedback.options.group)
				const userNumber = normaliseUserNumber(await context.parseVariablesInString(String(feedback.options.un ?? '')))
				return (
					!!group && !!userNumber && group.members.includes(userNumber) && self.isPlaybackActive(userNumber) === true
				)
			},
		},
		groupAnyActive: {
			type: 'boolean',
			name: 'Group: any playback is live',
			description: 'True while at least one playback of the group is up.',
			defaultStyle: { color: combineRgb(255, 255, 255), bgcolor: combineRgb(0, 102, 204) },
			options: [groupField],
			callback: (feedback) => {
				const group = self.getGroup(feedback.options.group)
				return !!group && group.members.some((member) => self.isPlaybackActive(member) === true)
			},
		},
		image: {
			type: 'advanced',
			name: 'Get image legend of playback',
			description: 'Updates the keys image to the image legend on your console',
			options: [USERNUMBER],
			callback: (feedback) => {
				if (self.imageList[feedback.options.un as any] !== undefined) {
					return {
						png64: self.imageList[feedback.options.un as any],
					}
				} else {
					return {
						png64: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
					}
				}
			},
		},
	})
}

import type {
	CompanionActionContext,
	CompanionActionDefinitions,
	CompanionOptionValues,
	SomeCompanionActionInputField,
} from '@companion-module/base'
import type { ModuleInstance } from '../main.js'
import { finiteNumber, scriptPath } from '../api/commands.js'
import { normaliseUserNumber, parseMembers, stepMember, type ActivePolicy } from '../groups.js'

export const CUSTOM_GROUP = '__custom'

function groupFields(self: ModuleInstance): SomeCompanionActionInputField[] {
	const choices = [
		...self.groups.map((group) => ({ id: group.id, label: `${group.name} (${group.members.join(', ')})` })),
		{ id: CUSTOM_GROUP, label: 'Custom list…' },
	]
	return [
		{
			type: 'dropdown',
			id: 'group',
			label: 'Group',
			default: choices[0].id,
			choices,
			tooltip: 'Groups are listed in the module settings. Choose "Custom list…" to type the playbacks here.',
		},
		{
			type: 'textinput',
			id: 'members',
			label: 'Playbacks in the group (user numbers, e.g. 37-42, 50)',
			default: '',
			useVariables: true,
			isVisible: (options) => options.group === '__custom',
		},
	]
}

const targetField: SomeCompanionActionInputField = {
	type: 'textinput',
	id: 'un',
	label: 'User number to fire',
	default: '1',
	useVariables: true,
}
const levelField: SomeCompanionActionInputField = {
	type: 'number',
	id: 'percentage',
	label: 'Level (%)',
	default: 100,
	min: 0,
	max: 100,
}
const releaseFields: SomeCompanionActionInputField[] = [
	{
		type: 'number',
		id: 'ft',
		label: 'Release fade time (seconds)',
		default: 0,
		min: 0,
		max: 9999,
		tooltip: "Ignored when 'Use master release time' is ticked",
	},
	{ type: 'checkbox', id: 'masterft', label: 'Use master release time', default: true },
]

async function resolveMembers(
	self: ModuleInstance,
	options: CompanionOptionValues,
	context: CompanionActionContext,
): Promise<string[]> {
	if (options.group === CUSTOM_GROUP) {
		const { members, errors } = parseMembers(await context.parseVariablesInString(String(options.members ?? '')))
		if (errors.length) throw new Error(errors.join('; '))
		if (!members.length) throw new Error('List at least one playback')
		return members
	}
	const group = self.getGroup(options.group)
	if (!group) throw new Error('That group is no longer in the module settings')
	return group.members
}

async function resolveTarget(options: CompanionOptionValues, context: CompanionActionContext): Promise<string> {
	const text = await context.parseVariablesInString(String(options.un ?? ''))
	const userNumber = normaliseUserNumber(text)
	if (!userNumber) throw new Error(`"${text}" is not a valid user number`)
	return userNumber
}

function releaseOptions(options: CompanionOptionValues): { fadeTime: number; useMasterReleaseTime: boolean } {
	return { fadeTime: finiteNumber(options.ft ?? 0, 0, 9999), useMasterReleaseTime: options.masterft !== false }
}

function wrap(
	self: ModuleInstance,
	name: string,
	run: (options: CompanionOptionValues, context: CompanionActionContext) => Promise<void>,
) {
	return async (action: { options: CompanionOptionValues }, context: CompanionActionContext): Promise<void> => {
		try {
			await run(action.options, context)
		} catch (error) {
			self.log('error', `${name}: ${error instanceof Error ? error.message : String(error)}`)
		}
	}
}

export function getGroupActions(self: ModuleInstance): CompanionActionDefinitions {
	const groups = groupFields(self)
	return {
		groupFireExclusive: {
			name: 'Group: Fire playback exclusively (release the rest of the group)',
			description:
				'Releases the other playbacks of the group, then fires this one, in a single step. Replaces "Release all playbacks" + wait + "Playback @ Percentage".',
			options: [
				...groups,
				targetField,
				levelField,
				{
					type: 'dropdown',
					id: 'ifActive',
					label: 'If this playback is already live',
					default: 'keep',
					choices: [
						{ id: 'keep', label: 'Leave it on' },
						{ id: 'refire', label: 'Refire it from the top' },
						{ id: 'release', label: 'Release it (toggle)' },
					],
				},
				{
					type: 'dropdown',
					id: 'scope',
					label: 'Release',
					default: 'group',
					choices: [
						{ id: 'group', label: 'Other playbacks in this group' },
						{ id: 'all', label: 'Every playback on the console' },
					],
				},
				...releaseFields,
				{
					type: 'number',
					id: 'delay',
					label: 'Pause between release and fire (ms)',
					default: 0,
					min: 0,
					max: 5000,
					tooltip: 'Commands are already sent strictly in order, so 0 is normally fine.',
				},
			],
			callback: wrap(self, 'Group fire', async (options, context) => {
				const scope = options.scope === 'all' ? 'all' : 'group'
				await self.fireExclusive({
					target: await resolveTarget(options, context),
					members: await resolveMembers(self, options, context),
					level: finiteNumber(options.percentage ?? 100, 0, 100) / 100,
					ifActive: (['keep', 'refire', 'release'].includes(String(options.ifActive))
						? options.ifActive
						: 'keep') as ActivePolicy,
					scope,
					delay: finiteNumber(options.delay ?? 0, 0, 5000),
					...releaseOptions(options),
				})
			}),
		},
		groupStep: {
			name: 'Group: Fire next / previous playback in the group',
			description: 'Moves to the next (or previous) playback of the group, releasing the current one. Wraps around.',
			options: [
				...groups,
				{
					type: 'dropdown',
					id: 'direction',
					label: 'Direction',
					default: 'next',
					choices: [
						{ id: 'next', label: 'Next' },
						{ id: 'previous', label: 'Previous' },
					],
				},
				levelField,
				...releaseFields,
			],
			callback: wrap(self, 'Group step', async (options, context) => {
				const members = await resolveMembers(self, options, context)
				const target = stepMember(
					members,
					(userNumber) => self.isPlaybackActive(userNumber),
					options.direction === 'previous' ? -1 : 1,
				)
				await self.fireExclusive({
					target,
					members,
					level: finiteNumber(options.percentage ?? 100, 0, 100) / 100,
					ifActive: 'keep',
					scope: 'group',
					delay: 0,
					...releaseOptions(options),
				})
			}),
		},
		groupRelease: {
			name: 'Group: Release every playback in the group',
			options: [...groups, ...releaseFields],
			callback: wrap(self, 'Group release', async (options, context) => {
				await self.releasePlaybacks(await resolveMembers(self, options, context), releaseOptions(options))
			}),
		},
		playbackToggle: {
			name: 'Playback: Toggle on / off',
			description: 'Fires the playback if it is off, releases it if it is live.',
			options: [targetField, levelField, ...releaseFields],
			callback: wrap(self, 'Playback toggle', async (options, context) => {
				const userNumber = await resolveTarget(options, context)
				if (self.isPlaybackActive(userNumber) === true) {
					await self.releasePlaybacks([userNumber], releaseOptions(options))
					return
				}
				const level = finiteNumber(options.percentage ?? 100, 0, 100) / 100
				if (await self.sendCommand(self.firePath(userNumber, level, false)))
					self.markPlaybacks({ [userNumber]: level > 0 })
			}),
		},
		playbackPlay: {
			name: 'Playback: Fire like a console button press (uses Titan playback groups)',
			description:
				"Fires through Titan's normal playback logic (Playbacks.PlayPlayback), so a playback group set up on the console can release the other members itself.",
			options: [targetField, levelField],
			callback: wrap(self, 'Playback play', async (options, context) => {
				const userNumber = await resolveTarget(options, context)
				const level = finiteNumber(options.percentage ?? 100, 0, 100) / 100
				const sent = await self.sendCommand(
					scriptPath('Playbacks.PlayPlayback', { handle_userNumber: userNumber, level_level: level, accuracy: 0.05 }),
				)
				if (sent) self.markPlaybacks({ [userNumber]: level > 0 })
			}),
		},
	}
}

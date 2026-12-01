import { Regex, type SomeCompanionConfigField } from '@companion-module/base'

export interface ModuleConfig {
	info: string
	host: string
	port: number
	pollInterval: number
	groupsInfo: string
	groups: string
}

export const DEFAULT_POLL_INTERVAL = 1000

export function GetConfigFields(): SomeCompanionConfigField[] {
	return [
		{
			type: 'static-text',
			id: 'info',
			width: 12,
			label: 'Information',
			value:
				'This module communicates with Titan using the HTTP WebAPI. This WebAPI is available on consoles and on Titan PC with a T2 or above.',
		},
		{
			type: 'textinput',
			id: 'host',
			label: 'Target IP',
			width: 6,
			regex: Regex.IP,
			default: '127.0.0.1',
			required: true,
		},
		{
			type: 'number',
			id: 'port',
			label: 'Target Port',
			width: 3,
			default: 4430,
			min: 1,
			max: 65535,
			step: 1,
			required: true,
		},
		{
			type: 'number',
			id: 'pollInterval',
			label: 'Status refresh (ms)',
			tooltip: 'How often playback states are read from Titan. Lower is snappier feedback; 1000 is a good default.',
			width: 3,
			default: DEFAULT_POLL_INTERVAL,
			min: 250,
			max: 10000,
			step: 50,
			required: true,
		},
		{
			type: 'static-text',
			id: 'groupsInfo',
			width: 12,
			label: 'Playback groups',
			value:
				'List groups of playbacks where only one should be live at a time, by user number. Write each group as <b>Name: members</b> and separate groups with <b>;</b>. Ranges are allowed. Example: <code>Looks: 37-42; Specials: 50, 51, 55</code>',
		},
		{
			type: 'textinput',
			id: 'groups',
			label: 'Groups',
			width: 12,
			default: '',
		},
	]
}

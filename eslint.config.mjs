import { generateEslintConfig } from '@companion-module/tools/eslint/config.mjs'

const base = await generateEslintConfig({
	enableTypescript: true,
})

export default [
	...base,
	{
		// Tests import the compiled module from dist/, which is built after lint and is not published.
		files: ['test/**/*.mjs'],
		rules: { 'n/no-unpublished-import': 'off', 'n/no-missing-import': 'off' },
	},
]

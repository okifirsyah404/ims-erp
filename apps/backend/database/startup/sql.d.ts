// `import sql from './migration.sql' with { type: 'text' }` (Bun text loader):
// the file content as a string, embedded in the compiled binary.
declare module '*.sql' {
	const content: string;
	export default content;
}

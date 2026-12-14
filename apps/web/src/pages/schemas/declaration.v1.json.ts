import type { APIRoute } from 'astro'
// The schema's one home is the npm package, which ships it; the site serves the same file
// at the URL its `$id` names.
import schema from '../../../../../packages/cyber-truss/schemas/declaration.v1.json'

export const GET: APIRoute = () =>
	new Response(`${JSON.stringify(schema, null, '\t')}\n`, { headers: { 'Content-Type': 'application/schema+json' } })

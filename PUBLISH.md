# Publishing oddslink to npm

Publishing runs from `.github/workflows/publish.yml` when a `v*` tag is pushed to
`OddsLinkAPI/oddslink-js`. It re-runs lint, types, tests, build and package checks,
checks the tag equals `package.json` `version`, then runs `npm publish --provenance --access public`.

## One-time setup

1. Create the public repo `OddsLinkAPI/oddslink-js` and push `main`.
   Description: "Official JavaScript/TypeScript client for the OddsLink sports odds API".
   Homepage: https://oddslink.app. Topics: sports-betting, odds-api, sportsbook, sports-odds,
   betting-odds, pinnacle, draftkings, fanduel, typescript, javascript, nodejs.
2. Re-check the name is free: https://registry.npmjs.org/oddslink should answer 404.
   Fallbacks: `oddslink-api`, `oddslink-client` (change `name` in package.json and the README).
3. Create an npmjs.com account with 2FA on. Pick ONE way to authenticate the workflow:
   - Trusted publishing (no secret): npm only lets you add a trusted publisher to an existing
     package, so publish 0.1.0 once by hand (`npm login`, `npm run build`, `npm publish --access public`),
     do not push the v0.1.0 tag (the version already exists),
     then on npmjs.com > oddslink > Settings > Trusted publishing add GitHub Actions with
     owner `OddsLinkAPI`, repo `oddslink-js`, workflow `publish.yml`. Tags from v0.1.1 on publish with no token.
   - Token: create a granular access token with read and write access to all packages (`oddslink`
     cannot be picked before it exists) and add it as the repo secret `NPM_TOKEN`. The first
     release can then go through the workflow too. After it, switch to trusted publishing.

## Each release

1. Update `version` in `package.json` AND `src/version.ts` (a test keeps them equal), and `CHANGELOG.md`.
2. Run `npm ci && npm run lint && npm run typecheck && npm test && npm run build && npx publint && npx attw --pack . && npm run smoke`.
3. Commit, then `git tag v0.1.0 && git push origin main v0.1.0`.
4. Check https://www.npmjs.com/package/oddslink and `npm install oddslink` in a clean folder.

## Updating the API types

`spec/openapi.json` is the public spec (https://oddslink.app/openapi.json). To refresh:
download it over `spec/openapi.json`, run `npm run generate` (writes `src/schema.ts`), add any
new names to `src/types.ts`, then run the checks above.

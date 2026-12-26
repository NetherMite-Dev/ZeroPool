# Contributing to ZeroPool

## Adding or Updating a Keyless Provider

1. Edit `registry/providers.json` following `registry/schema.json`.
2. Ensure every new provider genuinely works **without mandatory login or payment** if marked `authType: "keyless"`. Optional free-tier-with-key providers must use `authType: "byok-optional"`.
3. Update `lastVerified` to the verification date (`YYYY-MM-DD`).
4. Run validation and tests:
   ```bash
   npm run registry:validate
   npm test
   ```
5. Optionally probe live reachability:
   ```bash
   npm run registry:probe
   ```
6. Record notable additions or removals in `registry/CHANGELOG.md`.

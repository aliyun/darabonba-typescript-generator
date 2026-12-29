# ECS endpoint header regression

Run `npm test` at the generator root first. The fixture uses the POP RPC
DescribeRegions DSL with one region mapping and the OpenApi.OpenApiUtil
export. It includes only the declarations needed to parse this product.
The snapshot covers the generated client, including its constructor and API.

Install the SDK dependencies in test/output/pop-ecs and select the target @alicloud/openapi-core.

```sh
cd test/output/pop-ecs
npm run build
node ../../pop-ecs/header.js node ../../pop-ecs/main.js .
```

The probe sends a signed request with dummy credentials to a loopback server,
checks the decoded request ID and requires exactly one request with `ep=p`.
Repeat with the previous Core, adding `--legacy` immediately after `header.js`
to check the same API call without requiring phase-two metadata.

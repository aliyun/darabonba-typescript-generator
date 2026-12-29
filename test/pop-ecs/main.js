'use strict';

const assert = require('assert');
const path = require('path');
const { createRequire } = require('module');
const load = createRequire(path.resolve(process.argv[2], 'package.json'));
const { default: Client, DescribeRegionsRequest } = load('./dist/client');
const { $OpenApiUtil } = load('@alicloud/openapi-core');

async function main() {
  assert(process.env.ECS_TEST_ENDPOINT, 'run via header.js');
  const client = new Client(new $OpenApiUtil.Config({
    endpoint: process.env.ECS_TEST_ENDPOINT,
    protocol: 'HTTP',
    regionId: 'cn-hangzhou',
    accessKeyId: 'example',
    accessKeySecret: 'example-secret'
  }));
  const response = await client.describeRegions(new DescribeRegionsRequest({}));
  assert.strictEqual(response.body.requestId, 'local-ecs-test');
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});

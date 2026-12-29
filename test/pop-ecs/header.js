'use strict';

// Run the generated product against a real Core. No cloud account is needed.
const assert = require('assert');
const http = require('http');
const { spawn } = require('child_process');
const args = process.argv.slice(2);
const legacy = args[0] === '--legacy';
if (legacy) {
  args.shift();
}
assert(args.length, 'Expected the SDK probe command');
const calls = [];
const server = http.createServer((request, response) => {
  calls.push(request.headers['user-agent']);
  request.resume();
  response.writeHead(200, { 'Content-Type': 'application/json' });
  response.end('{"RequestId":"local-ecs-test"}');
});
server.listen(0, '127.0.0.1', () => {
  const child = spawn(args[0], args.slice(1), {
    stdio: 'inherit',
    env: { ...process.env, ECS_TEST_ENDPOINT: '127.0.0.1:' + server.address().port }
  });
  const timeout = setTimeout(() => child.kill(), 60000);
  child.on('error', error => {
    clearTimeout(timeout);
    server.close();
    throw error;
  });
  child.on('close', code => {
    clearTimeout(timeout);
    server.close();
    assert.strictEqual(code, 0, 'DescribeRegions failed');
    assert.strictEqual(calls.length, 1);
    assert(calls[0], 'missing User-Agent');
    const source = /[(;]ep=([^;)]+)/.exec(calls[0]);
    console.log('DescribeRegions received once, endpoint source =', source ? source[1] : 'absent');
    if (!legacy) {
      assert.match(calls[0], /[(;]ep=p[;)]/, 'the supplied endpoint must be reported as provided');
    }
  });
});

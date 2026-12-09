const {strict: assert} = require('assert');
const {createServer, request} = require('http');
const {mkdirSync, mkdtempSync, rmSync, writeFileSync} = require('fs');
const {join} = require('path');
const {tmpdir} = require('os');

const staticHandler = require('../cjs');

const root = mkdtempSync(join(tmpdir(), 'static-handler-'));
const publicDir = join(root, 'public');

mkdirSync(join(publicDir, 'sub'), {recursive: true});
writeFileSync(join(publicDir, 'index.html'), 'index');
writeFileSync(join(publicDir, 'hello.txt'), 'hello');
writeFileSync(join(publicDir, 'sub', 'index.html'), 'sub');
writeFileSync(join(root, 'secret.txt'), 'TOP SECRET');

const handler = staticHandler(publicDir);

const server = createServer((req, res) => {
  if (handler(req, res))
    return;

  res.writeHead(404);
  res.end();
});

const get = (path) => new Promise((resolve, reject) => {
  const req = request({
    host: '127.0.0.1',
    port: server.address().port,
    path,
    method: 'GET',
  }, (res) => {
    let body = '';
    res.setEncoding('utf8');
    res.on('data', (chunk) => body += chunk);
    res.on('end', () => resolve({status: res.statusCode, body}));
  });
  req.on('error', reject);
  req.end();
});

const main = async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

  try {
    let res = await get('/');
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body, 'index');

    res = await get('/hello.txt?cache=1');
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body, 'hello');

    res = await get('/sub');
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body, 'sub');

    for (const path of [
      '/../secret.txt',
      '/%2e%2e/secret.txt',
      '/..%2fsecret.txt',
      '/../../../../../../../../etc/passwd',
      '/..%5csecret.txt',
    ]) {
      res = await get(path);
      assert.strictEqual(res.status, 404, `${path} must not be served`);
    }

    res = await get('/missing.txt');
    assert.strictEqual(res.status, 404);
  }
  finally {
    await new Promise((resolve) => server.close(resolve));
    rmSync(root, {recursive: true, force: true});
  }
};

main().then(
  () => console.log('ok'),
  (error) => {
    console.error(error);
    process.exitCode = 1;
  }
);

'use strict';

const path = require('path');
const fs = require('fs');
const assert = require('assert');
const childProcess = require('child_process');

const DSL = require('@darabonba/parser');
const ts = require('typescript');

let Generator = require('../lib/generator');

function removeDirectory(directory) {
  if (!fs.existsSync(directory)) {
    return;
  }
  for (const name of fs.readdirSync(directory)) {
    const entry = path.join(directory, name);
    if (fs.lstatSync(entry).isDirectory()) {
      removeDirectory(entry);
    } else {
      fs.unlinkSync(entry);
    }
  }
  fs.rmdirSync(directory);
}

function checkWithSuffix(expectedDir, outputDir, suffix) {
  if(!fs.existsSync(outputDir)) {
    assert.ok(false);
  }
  const files = fs.readdirSync(outputDir, { withFileTypes: true });
  
  for (const file of files) {
    const filePath = path.join(outputDir, file.name);

    if (file.isDirectory()) {
      checkWithSuffix(path.join(expectedDir, file.name), filePath, suffix);
    } else if (file.name.endsWith(suffix)) {
      const expectedPath = path.join(expectedDir, file.name);
      const expected = fs.readFileSync(expectedPath, 'utf8');
      const actual = fs.readFileSync(filePath, 'utf8');
      assert.deepStrictEqual(actual, expected);
    }
  }
}

function generate(mainFilePath, outputDir, pkgInfo = {}, inputDsl) {
  const generator = new Generator({
    outputDir,
    ...pkgInfo
  });

  const dsl = inputDsl || fs.readFileSync(mainFilePath, 'utf8');
  const ast = DSL.parse(dsl, mainFilePath);
  generator.visit(ast);
  const clientPath = path.join(outputDir, 'src/client.ts');
  return fs.readFileSync(clientPath, 'utf8');
}

function compileGeneratedClient(outputDir) {
  const coreDir = path.join(outputDir, 'node_modules/@alicloud/openapi-core');
  const daraDir = path.join(outputDir, 'node_modules/@darabonba/typescript');
  fs.mkdirSync(coreDir, { recursive: true });
  fs.mkdirSync(daraDir, { recursive: true });
  fs.writeFileSync(path.join(coreDir, 'index.d.ts'), [
    'export declare namespace $OpenApiUtil {',
    '  interface Config { endpoint?: string; }',
    '}',
    'export default class OpenApi {',
    '  _endpoint: string;',
    '  constructor(config: $OpenApiUtil.Config);',
    '}',
    ''
  ].join('\n'));
  fs.writeFileSync(path.join(coreDir, 'index.js'), [
    'class OpenApi {',
    '  constructor(config) { this._endpoint = config.endpoint; }',
    '}',
    'exports.__esModule = true;',
    'exports.default = OpenApi;',
    ''
  ].join('\n'));
  fs.writeFileSync(path.join(daraDir, 'index.d.ts'), 'export {};\n');
  fs.writeFileSync(path.join(daraDir, 'index.js'), 'module.exports = {};\n');
  const requireTypes = path.join(outputDir, 'src/require.d.ts');
  fs.writeFileSync(requireTypes, 'declare function require(id: string): any;\n');
  const program = ts.createProgram([path.join(outputDir, 'src/client.ts'), requireTypes], {
    // This fixture supplies its own require declaration. Ignore any ambient @types/node.
    types: [],
    target: ts.ScriptTarget.ES2017,
    module: ts.ModuleKind.CommonJS,
    moduleResolution: ts.ModuleResolutionKind.NodeJs,
    outDir: path.join(outputDir, 'dist'),
    rootDir: path.join(outputDir, 'src'),
    declaration: true,
    esModuleInterop: true
  });
  const diagnostics = ts.getPreEmitDiagnostics(program);
  assert.deepStrictEqual(diagnostics.map(diagnostic => {
    const location = diagnostic.file && typeof diagnostic.start === 'number' ?
      `${diagnostic.file.fileName}:${diagnostic.file.getLineAndCharacterOfPosition(diagnostic.start).line + 1}: ` : '';
    return `${location}${ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n')}`;
  }), []);
  const emitted = program.emit();
  assert.deepStrictEqual(emitted.diagnostics.map(diagnostic => ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n')), []);
}

function check(mainFilePath, outputDir, expectedPath, pkgInfo = {}) {
  const actual = generate(mainFilePath, outputDir, pkgInfo);
  const expected = fs.readFileSync(expectedPath, 'utf8');
  assert.deepStrictEqual(actual, expected);
  checkWithSuffix(path.dirname(expectedPath), path.dirname(path.join(outputDir, 'src/client.ts')), '.ts');
}

describe('new Generator', function() {
  it('must pass in outputDir', function () {
    assert.throws(function () {
      new Generator({});
    }, function(err) {
      assert.deepStrictEqual(err.message, '`option.outputDir` should not empty');
      return true;
    });
  });

  it('empty module should ok', function () {
    const outputDir = path.join(__dirname, 'output/empty');
    const mainFilePath = path.join(__dirname, 'fixtures/empty/main.dara');
    check(mainFilePath, outputDir, path.join(__dirname, 'fixtures/empty/client.ts'));
  });

  it('one model should ok', function () {
    const outputDir = path.join(__dirname, 'output/model');
    const mainFilePath = path.join(__dirname, 'fixtures/model/main.dara');
    const pkgContent = fs.readFileSync(path.join(__dirname, 'fixtures/model/Darafile'), 'utf8');
    const pkg = JSON.parse(pkgContent);
    check(mainFilePath, outputDir, path.join(__dirname, 'fixtures/model/client.ts'), {
      pkgDir: path.join(__dirname, 'fixtures/model'),
      ...pkg
    });
  });

  it('one api should ok', function () {
    const outputDir = path.join(__dirname, 'output/api');
    const mainFilePath = path.join(__dirname, 'fixtures/api/main.dara');
    check(mainFilePath, outputDir, path.join(__dirname, 'fixtures/api/client.ts'));
  });

  it('one function should ok', function () {
    const outputDir = path.join(__dirname, 'output/function');
    const mainFilePath = path.join(__dirname, 'fixtures/function/main.dara');
    check(mainFilePath, outputDir, path.join(__dirname, 'fixtures/function/client.ts'));
  });

  it('const should ok', function () {
    const outputDir = path.join(__dirname, 'output/const');
    const mainFilePath = path.join(__dirname, 'fixtures/const/main.dara');
    check(mainFilePath, outputDir, path.join(__dirname, 'fixtures/const/client.ts'));
  });

  it('statements should ok', function () {
    const outputDir = path.join(__dirname, 'output/statements');
    const mainFilePath = path.join(__dirname, 'fixtures/statements/main.dara');
    check(mainFilePath, outputDir, path.join(__dirname, 'fixtures/statements/client.ts'));
  });

  it('import should ok', function () {
    const outputDir = path.join(__dirname, 'output/import');
    const mainFilePath = path.join(__dirname, 'fixtures/import/main.dara');
    const pkgContent = fs.readFileSync(path.join(__dirname, 'fixtures/import/Darafile'), 'utf8');
    const pkg = JSON.parse(pkgContent);
    check(mainFilePath, outputDir, path.join(__dirname, 'fixtures/import/client.ts'), {
      pkgDir: path.join(__dirname, 'fixtures/import'),
      ...pkg
    });
  });

  it('complex should ok', function () {
    const outputDir = path.join(__dirname, 'output/complex');
    const mainFilePath = path.join(__dirname, 'fixtures/complex/main.dara');
    const pkgContent = fs.readFileSync(path.join(__dirname, 'fixtures/complex/Darafile'), 'utf8');
    const pkg = JSON.parse(pkgContent);
    check(mainFilePath, outputDir, path.join(__dirname, 'fixtures/complex/client.ts'), {
      pkgDir: path.join(__dirname, 'fixtures/complex'),
      ...pkg
    });
    const generated = fs.readFileSync(path.join(outputDir, 'src/client.ts'), 'utf8');
    assert.ok(!generated.includes('productVersion'));
    assert.ok(!generated.includes('endpointSource'));
  });

  it('add annotation should ok', function () {
    const outputDir = path.join(__dirname, 'output/annotation');
    const mainFilePath = path.join(__dirname, 'fixtures/annotation/main.dara');
    check(mainFilePath, outputDir, path.join(__dirname, 'fixtures/annotation/client.ts'), {editable: true});
  });

  it('add comments should ok', function () {
    const outputDir = path.join(__dirname, 'output/comment');
    const mainFilePath = path.join(__dirname, 'fixtures/comment/main.dara');
    const pkgContent = fs.readFileSync(path.join(__dirname, 'fixtures/comment/Darafile'), 'utf8');
    const pkg = JSON.parse(pkgContent);
    check(mainFilePath, outputDir, path.join(__dirname, 'fixtures/comment/client.ts'), {
      pkgDir: path.join(__dirname, 'fixtures/comment'),
      ...pkg,
      editable: 'true'
    });
  });

  it('add builtin should ok', function () {
    const outputDir = path.join(__dirname, 'output/builtin');
    const mainFilePath = path.join(__dirname, 'fixtures/builtin/main.dara');
    check(mainFilePath, outputDir, path.join(__dirname, 'fixtures/builtin/client.ts'), {editable: 1});
  });

  it('multi dara should ok', function () {
    const outputDir = path.join(__dirname, 'output/multi');
    const mainFilePath = path.join(__dirname, 'fixtures/multi/tea/sdk.dara');
    const pkgContent = fs.readFileSync(path.join(__dirname, 'fixtures/multi/tea/Darafile'), 'utf8');
    const expectedOverwritePath = path.join(__dirname, 'fixtures/multi/sdk/overwrite.ts');
    const expectedOverwrite = fs.readFileSync(expectedOverwritePath, 'utf8');
    const srcPath = path.join(outputDir, 'src');
    if(!fs.existsSync(srcPath)) {
      fs.mkdirSync(srcPath, {recursive: true});
    }
    fs.writeFileSync(path.join(srcPath, 'overwrite.ts'), expectedOverwrite);
    const pkg = JSON.parse(pkgContent);
    const generator = new Generator({
      outputDir,
      pkgDir: path.join(__dirname, 'fixtures/multi/tea'),
      ...pkg,
      editable: 'test-other'
    });
  
    const dsl = fs.readFileSync(mainFilePath, 'utf8');
    const ast = DSL.parse(dsl, mainFilePath);
    generator.visit(ast);
    
    checkWithSuffix(path.join(__dirname, 'fixtures/multi/sdk'), path.join(__dirname, 'output/multi/src'), '.ts');
  });

  it('typedef should ok', function () {
    const outputDir = path.join(__dirname, 'output/typedef');
    const mainFilePath = path.join(__dirname, 'fixtures/typedef/main.dara');
    const pkgContent = fs.readFileSync(path.join(__dirname, 'fixtures/typedef/Darafile'), 'utf8');
    const pkg = JSON.parse(pkgContent);
    check(mainFilePath, outputDir, path.join(__dirname, 'fixtures/typedef/client.ts'), {
      pkgDir: path.join(__dirname, 'fixtures/typedef'),
      ...pkg
    });
  });

  it('tea should ok', function () {
    const outputDir = path.join(__dirname, 'output/tea');
    const mainFilePath = path.join(__dirname, 'fixtures/tea/main.tea');
    const pkgContent = fs.readFileSync(path.join(__dirname, 'fixtures/tea/Teafile'), 'utf8');
    const pkg = JSON.parse(pkgContent);
    check(mainFilePath, outputDir, path.join(__dirname, 'fixtures/tea/client.ts'), {
      pkgDir: path.join(__dirname, 'fixtures/tea'),
      ...pkg,
      editable: false
    });
  });

  it('OpenAPI product should propagate the effective package version and endpoint source', function () {
    const outputDir = path.join(__dirname, 'output/openapi');
    const pkgDir = path.join(__dirname, 'fixtures/openapi');
    const mainFilePath = path.join(pkgDir, 'main.dara');
    const pkg = JSON.parse(fs.readFileSync(path.join(pkgDir, 'Darafile'), 'utf8'));
    removeDirectory(outputDir);
    check(mainFilePath, outputDir, path.join(pkgDir, 'client.ts'), {
      pkgDir,
      ...pkg
    });
    const generated = fs.readFileSync(path.join(outputDir, 'src/client.ts'), 'utf8');
    assert.ok(generated.includes('super(config);'));
    assert.ok(generated.indexOf('super(config);') < generated.indexOf('const _endpointSource = this._endpoint;'));
    assert.ok(generated.indexOf('const _endpointSource = this._endpoint;') < generated.indexOf('(this as any)._attributeMap.key["productVersion"]'));
    assert.ok(generated.includes('if (!(this as any)._attributeMap)'));
    assert.ok(generated.includes('(this as any)._attributeMap = {};'));
    assert.ok(generated.includes('if (!(this as any)._attributeMap.key)'));
    assert.ok(generated.includes('(this as any)._attributeMap.key = {};'));
    assert.ok(generated.includes('(this as any)._attributeMap.key["productVersion"] = productVersion'));
    assert.ok(generated.includes('(this as any)._attributeMap.key["endpointSource"] = "p"'));
    assert.ok(generated.includes('(this as any)._attributeMap.key["endpointSource"] = "l"'));
    assert.ok(generated.includes('(this as any)._attributeMap.key["endpointSource"] = "u"'));
  });

  it('OpenAPI product should preserve package priority and normalize only npm-compatible versions', function () {
    const pkgDir = path.join(__dirname, 'fixtures/openapi');
    const mainFilePath = path.join(pkgDir, 'main.dara');
    const pkg = JSON.parse(fs.readFileSync(path.join(pkgDir, 'Darafile'), 'utf8'));
    const existingDir = path.join(__dirname, 'output/openapi-existing-version');
    removeDirectory(existingDir);
    fs.mkdirSync(existingDir, { recursive: true });
    fs.writeFileSync(path.join(existingDir, 'package.json'), JSON.stringify({ name: '@alicloud/existing', version: '9.8.7+existing.4' }));
    const existing = generate(mainFilePath, existingDir, {
      pkgDir,
      ...pkg,
      packageName: '@alicloud/configured',
      releases: { ts: '@alicloud/release:1.2.3' }
    });
    assert.ok(existing.includes('(this as any)._attributeMap.key["productVersion"] = productVersion'));
    assert.ok(existing.includes("require('../package.json')"));
    const existingPackage = JSON.parse(fs.readFileSync(path.join(existingDir, 'package.json'), 'utf8'));
    assert.strictEqual(existingPackage.name, '@alicloud/existing');
    assert.strictEqual(existingPackage.version, '9.8.7+existing.4');

    const cases = [
      ['@alicloud/example:^2.3.4', 'u'],
      ['@alicloud/example:~2.3.4', 'u'],
      ['@alicloud/example:01.2.3', 'u'],
      ['@alicloud/example:1.2.3-01', 'u'],
      ['@alicloud/example:2.3.4-beta.1', '2.3.4-beta.1'],
      ['@alicloud/example:2.3.4+build.7', '2.3.4+build.7'],
      ['@alicloud/example:0.0.0', '0.0.0'],
      ['@alicloud/example:v3.4.5', '3.4.5'],
      ['@alicloud/example:9007199254740991.0.0', '9007199254740991.0.0'],
      ['@alicloud/example:9007199254740992.0.0', 'u'],
      ['@alicloud/example:1.0.0 || 2.0.0', 'u'],
      ['@alicloud/example:not-a-version', 'u'],
      [null, 'u'],
    ];
    cases.forEach(([release, expected], index) => {
      const caseOutputDir = path.join(__dirname, `output/openapi-release-${index}`);
      removeDirectory(caseOutputDir);
      const generated = generate(mainFilePath, caseOutputDir, {
        pkgDir,
        ...pkg,
        packageName: '@alicloud/configured',
        releases: release === null ? {} : { ts: release }
      });
      assert.ok(generated.includes('(this as any)._attributeMap.key["productVersion"] = productVersion'), release);
      assert.ok(generated.includes("require('../package.json')"), release);
      const packageJson = JSON.parse(fs.readFileSync(path.join(caseOutputDir, 'package.json'), 'utf8'));
      assert.strictEqual(packageJson.name, '@alicloud/configured');
      assert.strictEqual(packageJson.version, expected === 'u' ? '1.0.0' : expected);
    });
  });

  it('OpenAPI product should read the installed package version after npm version', function () {
    const outputDir = path.join(__dirname, 'output/openapi-installed-version');
    removeDirectory(outputDir);
    const pkgDir = path.join(__dirname, 'fixtures/openapi');
    const mainFilePath = path.join(pkgDir, 'main.dara');
    const pkg = JSON.parse(fs.readFileSync(path.join(pkgDir, 'Darafile'), 'utf8'));
    const generated = generate(mainFilePath, outputDir, {
      pkgDir,
      ...pkg,
      releases: { ts: '@alicloud/example:2.3.4+build.7' }
    });
    childProcess.execFileSync('npm', ['version', '2.4.0', '--no-git-tag-version'], {
      cwd: outputDir,
      stdio: 'pipe'
    });
    assert.strictEqual(JSON.parse(fs.readFileSync(path.join(outputDir, 'package.json'), 'utf8')).version, '2.4.0');
    assert.ok(generated.includes("require('../package.json')"));
    assert.ok(!generated.includes('_attributeMap.key["productVersion"] = "2.3.4+build.7"'));
  });

  it('OpenAPI product should compile and read package versions with a require constructor parameter', function () {
    const outputDir = path.join(__dirname, 'output/openapi-require-parameter');
    removeDirectory(outputDir);
    const pkgDir = path.join(__dirname, 'fixtures/openapi');
    const mainFilePath = path.join(pkgDir, 'main.dara');
    const pkg = JSON.parse(fs.readFileSync(path.join(pkgDir, 'Darafile'), 'utf8'));
    const original = fs.readFileSync(mainFilePath, 'utf8');
    const dsl = original.replace(/init\(config: OpenApi\.Config\) \{[\s\S]*?\n\}/,
      'init(require: OpenApi.Config) {\n  super(require);\n}');
    const generated = generate(mainFilePath, outputDir, { pkgDir, ...pkg }, dsl);
    assert.ok(generated.includes('constructor(require: $OpenApi.$OpenApiUtil.Config)'));
    assert.ok(generated.includes('super(require);'));
    compileGeneratedClient(outputDir);
    assert.ok(generated.includes('function _readPackageVersion()'));
    assert.ok(generated.includes('const installedVersion = _readPackageVersion();'));

    const Client = require(path.join(outputDir, 'dist/client.js')).default;
    const packagePath = path.join(outputDir, 'package.json');
    const missingPackagePath = path.join(outputDir, 'package.json.missing');
    fs.renameSync(packagePath, missingPackagePath);
    let fallback;
    try {
      fallback = new Client({});
    } finally {
      fs.renameSync(missingPackagePath, packagePath);
    }
    assert.strictEqual(fallback._attributeMap.key.productVersion, 'u');
    const installed = new Client({});
    assert.strictEqual(installed._attributeMap.key.productVersion, '1.2.3');
    removeDirectory(path.join(outputDir, 'dist'));
    removeDirectory(path.join(outputDir, 'node_modules'));
  });

  it('non-OpenAPI products should keep the default package version', function () {
    const outputDir = path.join(__dirname, 'output/non-openapi-default-version');
    removeDirectory(outputDir);
    const pkgDir = path.join(__dirname, 'fixtures/tea');
    const mainFilePath = path.join(pkgDir, 'main.tea');
    const pkg = JSON.parse(fs.readFileSync(path.join(pkgDir, 'Teafile'), 'utf8'));
    generate(mainFilePath, outputDir, {
      pkgDir,
      ...pkg,
      releases: { ts: '@alicloud/example:2.3.4' }
    });
    assert.strictEqual(JSON.parse(fs.readFileSync(path.join(outputDir, 'package.json'), 'utf8')).version, '1.0.0');
  });

  it('OpenAPI product should avoid parent snapshot temporary collisions', function () {
    const pkgDir = path.join(__dirname, 'fixtures/openapi');
    const mainFilePath = path.join(pkgDir, 'main.dara');
    const pkg = JSON.parse(fs.readFileSync(path.join(pkgDir, 'Darafile'), 'utf8'));
    const original = fs.readFileSync(mainFilePath, 'utf8');
    const dsl = original.replace(/init\(config: OpenApi\.Config\) \{[\s\S]*?\n\}/,
      'init(_endpointSource: OpenApi.Config) {\n  super(_endpointSource);\n}');
    const generated = generate(mainFilePath, path.join(__dirname, 'output/openapi-snapshot-collision'), { pkgDir, ...pkg }, dsl);
    assert.ok(generated.includes('const __endpointSource = this._endpoint;'));
    assert.ok(generated.includes('this._endpoint !== __endpointSource'));
  });

  it('OpenAPI product should compare the final endpoint with the parent snapshot', function () {
    const pkgDir = path.join(__dirname, 'fixtures/openapi');
    const mainFilePath = path.join(pkgDir, 'main.dara');
    const pkg = JSON.parse(fs.readFileSync(path.join(pkgDir, 'Darafile'), 'utf8'));
    const original = fs.readFileSync(mainFilePath, 'utf8');
    const dsl = original.replace(/init\(config: OpenApi\.Config\) \{[\s\S]*?\n\}/,
      'init(config: OpenApi.Config) {\n  super(config);\n  @endpoint = getEndpoint(\'ecs\', @regionId, @endpointRule, @network, @suffix, @endpointMap, @endpoint);\n}')
      .replace('extends OpenApi;', 'extends OpenApi;\n\ntype @endpoint = string\ntype @regionId = string\ntype @endpointRule = string\ntype @network = string\ntype @suffix = string\ntype @endpointMap = map[string]string') +
      '\nfunction getEndpoint(productId: string, regionId: string, endpointRule: string, network: string, suffix: string, endpointMap: map[string]string, endpoint: string): string {\n  return endpoint;\n}\n';
    const generated = generate(mainFilePath, path.join(__dirname, 'output/openapi-product-shape'), { pkgDir, ...pkg }, dsl);
    assert.ok(generated.includes('const _endpointSource = this._endpoint;'));
    assert.ok(generated.includes('this._endpoint !== _endpointSource'));
    assert.ok(generated.includes('(this as any)._attributeMap.key["endpointSource"] = "p";'));
  });

  it('OpenAPI product should support empty, multi-parameter, non-Config and escaped constructors', function () {
    const pkgDir = path.join(__dirname, 'fixtures/openapi');
    const mainFilePath = path.join(pkgDir, 'main.dara');
    const pkg = JSON.parse(fs.readFileSync(path.join(pkgDir, 'Darafile'), 'utf8'));
    const original = fs.readFileSync(mainFilePath, 'utf8');
    const replaceInit = init => original.replace(/init\(config: OpenApi\.Config\) \{[\s\S]*?\n\}/, init);
    const generateInit = (name, init) => {
      const caseOutputDir = path.join(__dirname, `output/openapi-${name}`);
      removeDirectory(caseOutputDir);
      return generate(mainFilePath, caseOutputDir, { pkgDir, ...pkg }, replaceInit(init));
    };

    const zero = generateInit('zero', 'init() {\n  super(new OpenApi.Config{});\n}');
    assert.ok(zero.includes('constructor()'));
    assert.ok(zero.includes('(this as any)._attributeMap.key["productVersion"] = productVersion'));
    assert.ok(zero.includes('(this as any)._attributeMap.key["endpointSource"] = "u"'));

    const multi = generateInit('multi', 'init(label: string, config: OpenApi.Config) {\n  super(config);\n}');
    assert.ok(multi.includes('const _endpointSource = this._endpoint;'));
    assert.ok(multi.includes('else if (this._endpoint !== _endpointSource)'));
    assert.ok(!multi.includes('label.endpoint'));

    const nonConfig = generateInit('non-config', 'init(label: string) {\n  super(new OpenApi.Config{});\n}');
    assert.ok(!nonConfig.includes('label.endpoint'));
    assert.ok(nonConfig.includes('(this as any)._attributeMap.key["endpointSource"] = "u"'));

    const escaped = generateInit('escaped', 'init(function: OpenApi.Config) {\n  super(function);\n}');
    assert.ok(escaped.includes('const _endpointSource = this._endpoint;'));
    assert.ok(escaped.includes('else if (this._endpoint !== _endpointSource)'));
    assert.ok(!escaped.includes('!!function.endpoint'));

    const alias = generateInit('alias', 'init(config: OpenApi.Config) {\n  var cfg = config;\n  super(cfg);\n}');
    const aliasSnapshot = 'const _endpointSource = this._endpoint;';
    assert.ok(alias.includes(aliasSnapshot));
    assert.ok(alias.indexOf('super(cfg);') < alias.indexOf(aliasSnapshot));
    assert.ok(alias.includes('else if (this._endpoint !== _endpointSource)'));
    assert.ok(alias.includes('(this as any)._attributeMap.key["endpointSource"] = "p";'));

    const copied = generateInit('copied-alias', 'type @endpoint = string\n\ninit(config: OpenApi.Config) {\n  var cfg = config;\n  super(cfg);\n  @endpoint = config.endpoint;\n}');
    assert.ok(copied.includes(aliasSnapshot));
    assert.ok(copied.includes('(this as any)._attributeMap.key["endpointSource"] = "p";'));

    const mutated = generateInit('mutated', 'init(config: OpenApi.Config) {\n  super(config);\n  config.endpoint = "";\n}');
    const snapshot = 'const _endpointSource = this._endpoint;';
    assert.ok(mutated.indexOf(snapshot) >= 0);
    assert.ok(mutated.indexOf('super(config);') < mutated.indexOf(snapshot));
    assert.ok(mutated.indexOf(snapshot) < mutated.indexOf('config.endpoint = "";'));
    assert.ok(mutated.includes('else if (this._endpoint !== _endpointSource)'));
    assert.ok(!mutated.includes('if (config.endpoint)'));

    const local = generateInit('local', 'type @endpoint = string\n\ninit(config: OpenApi.Config) {\n  super(config);\n  @endpoint = "https://local.example";\n}');
    assert.ok(local.includes('const _endpointSource = this._endpoint;'));
    assert.ok(local.includes('else if (this._endpoint !== _endpointSource)'));
  });

  it('OpenAPI product should reject a rebound Config parameter or alias as user input', function () {
    const pkgDir = path.join(__dirname, 'fixtures/openapi');
    const mainFilePath = path.join(pkgDir, 'main.dara');
    const pkg = JSON.parse(fs.readFileSync(path.join(pkgDir, 'Darafile'), 'utf8'));
    const original = fs.readFileSync(mainFilePath, 'utf8');
    const generateInit = (name, init) => {
      const caseOutputDir = path.join(__dirname, `output/openapi-${name}`);
      removeDirectory(caseOutputDir);
      const dsl = original.replace(/init\(config: OpenApi\.Config\) \{[\s\S]*?\n\}/, init);
      return generate(mainFilePath, caseOutputDir, { pkgDir, ...pkg }, dsl);
    };
    const endpointSourceP = '(this as any)._attributeMap.key["endpointSource"] = "p";';
    const endpointSourceU = '(this as any)._attributeMap.key["endpointSource"] = "u";';

    const rebound = generateInit('rebound-config', 'init(config: OpenApi.Config) {\n  config = new OpenApi.Config{};\n  super(config);\n}');
    assert.ok(rebound.includes(endpointSourceU));
    assert.ok(!rebound.includes(endpointSourceP));

    const reboundAlias = generateInit('rebound-alias', 'init(config: OpenApi.Config) {\n  var cfg = config;\n  cfg = new OpenApi.Config{};\n  super(cfg);\n}');
    assert.ok(reboundAlias.includes(endpointSourceU));
    assert.ok(!reboundAlias.includes(endpointSourceP));
  });

  it('OpenAPI core products should reference signatures and model fields through OpenApiUtil', function () {
    const pkgDir = path.join(__dirname, 'fixtures/openapi-core');
    const outputDir = path.join(__dirname, 'output/openapi-core-models');
    const pkg = JSON.parse(fs.readFileSync(path.join(pkgDir, 'Darafile'), 'utf8'));
    removeDirectory(outputDir);
    check(path.join(pkgDir, 'main.dara'), outputDir, path.join(pkgDir, 'client.ts'), { pkgDir, ...pkg });
    const generated = fs.readFileSync(path.join(outputDir, 'src/client.ts'), 'utf8');
    assert.ok(generated.includes('constructor(config: $OpenApi.$OpenApiUtil.Config)'));
    assert.ok(generated.includes('new $OpenApi.$OpenApiUtil.OpenApiRequest'));
    assert.ok(generated.includes('new $OpenApi.$OpenApiUtil.Params'));
    assert.ok(!generated.includes('new $OpenApi.OpenApiRequest'));
    assert.ok(!generated.includes('new $OpenApi.Params'));
    const model = fs.readFileSync(path.join(outputDir, 'src/models/CoreReferences.ts'), 'utf8');
    assert.ok(model.includes('config: $OpenApi.$OpenApiUtil.Config;'));
    assert.ok(model.includes('request: $OpenApi.$OpenApiUtil.OpenApiRequest;'));
    assert.ok(model.includes('params: $OpenApi.$OpenApiUtil.Params;'));
    assert.ok(!model.includes('$OpenApi.Config'));
    assert.ok(!model.includes('$OpenApi.OpenApiRequest'));
    assert.ok(!model.includes('$OpenApi.Params'));
  });

  it('OpenAPI product should scope metadata locals away from constructor parameters', function () {
    const pkgDir = path.join(__dirname, 'fixtures/openapi');
    const mainFilePath = path.join(pkgDir, 'main.dara');
    const pkg = JSON.parse(fs.readFileSync(path.join(pkgDir, 'Darafile'), 'utf8'));
    const original = fs.readFileSync(mainFilePath, 'utf8');
    const dsl = original.replace(/init\(config: OpenApi\.Config\) \{[\s\S]*?\n\}/,
      'init(productVersion: OpenApi.Config, _readPackageVersion: string) {\n  super(productVersion);\n}');
    const generated = generate(mainFilePath, path.join(__dirname, 'output/openapi-parameter-version-collision'), { pkgDir, ...pkg }, dsl);
    assert.ok(generated.includes('constructor(productVersion: $OpenApi.$OpenApiUtil.Config, _readPackageVersion: string)'));
    assert.ok(generated.includes('function __readPackageVersion()'));
    assert.ok(generated.includes('const installedVersion = __readPackageVersion();'));
    assert.ok(generated.includes('    {\n      let productVersion = \'u\';'));
    assert.ok(generated.includes('      (this as any)._attributeMap.key["productVersion"] = productVersion;\n    }'));
  });

  it('OpenAPI product should preserve version and endpoint fallback branches', function () {
    const generator = Object.create(Generator.prototype);
    generator.parentModule = { lexeme: 'OpenApi' };
    generator.imports = new Map([['OpenApi', '@alicloud/openapi-core']]);
    let generatedFallback = '';
    generator.emit = text => { generatedFallback += text; };
    generator.visitUserAgentMetadata({
      params: { params: [] },
      initBody: { stmts: [{ type: 'super', args: [] }] }
    }, 0);
    generator.visitUserAgentMetadata({ params: { params: [] }, initBody: { stmts: [] } }, 0);
    assert.ok(generatedFallback.includes('(this as any)._attributeMap.key["productVersion"] = productVersion'));
    assert.ok(generatedFallback.includes("let productVersion = 'u';"));
    assert.ok(generatedFallback.includes('(this as any)._attributeMap.key["endpointSource"] = "u"'));
    assert.ok(generatedFallback.includes('if (this._endpoint)'));
  });

  it('OpenAPI source resolver should handle missing, cyclic and unresolved aliases', function () {
    const generator = Object.create(Generator.prototype);
    generator.parentModule = { lexeme: 'OpenApi' };
    const variable = name => ({ type: 'variable', id: { lexeme: name } });
    const declare = (name, source) => ({ type: 'declare', id: { lexeme: name }, expr: variable(source) });
    const superCall = name => ({ type: 'super', args: [variable(name)] });
    const resolve = (stmts, params = []) => generator.getUserAgentConfigSource({
      initBody: { stmts },
      params: { params }
    });

    assert.deepStrictEqual(resolve([]), { superCalled: false, config: null });
    const cyclic = resolve([declare('a', 'b'), declare('b', 'a'), superCall('a')]);
    assert.strictEqual(cyclic.superCalled, true);
    assert.strictEqual(cyclic.config, null);

    const assigned = resolve([
      { type: 'assign', left: variable('config'), expr: { type: 'string' } },
      superCall('config')
    ]);
    assert.strictEqual(assigned.config, null);
    const unresolved = resolve([superCall('unknown')]);
    assert.strictEqual(unresolved.superCalled, true);
    assert.strictEqual(unresolved.config, null);
  });
});

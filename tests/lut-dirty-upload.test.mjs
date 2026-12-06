import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';

const bundle = await build({ entryPoints: ['utils/lutGpu.ts'], bundle: true, format: 'esm', write: false });
const { LutGpu, markSourceDirtyRect } = await import(
  'data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64')
);

test('dirty LUT uploads preserve the canvas colour space and fall back to a full upload on mismatch', () => {
  const fullUploads = [], partialUploads = [], pixelStore = [], scratchCopies = [], requestedSpaces = [];
  const noOp = () => {};
  const gl = {
    UNPACK_COLORSPACE_CONVERSION_WEBGL: 'unpack colour conversion',
    BROWSER_DEFAULT_WEBGL: 'browser conversion',
    getUniformLocation: () => null,
    getParameter: () => 8192,
    activeTexture: noOp,
    bindTexture: noOp,
    createTexture: () => ({}),
    texParameteri: noOp,
    texImage3D: noOp,
    uniform1i: noOp,
    uniform1f: noOp,
    texImage2D: (...args) => fullUploads.push(args),
    texSubImage2D: (...args) => partialUploads.push(args),
    pixelStorei: (...args) => pixelStore.push(args),
  };
  const gpu = new LutGpu({ width: 1, height: 1, addEventListener: noOp }, gl, {}, {}, {});
  let acceptsRequestedSpace = true;
  const originalDocument = globalThis.document;
  globalThis.document = {
    createElement(tag) {
      assert.equal(tag, 'canvas');
      return {
        getContext(kind, options) {
          assert.equal(kind, '2d');
          const space = options?.colorSpace ?? 'srgb';
          requestedSpaces.push(space);
          const colour = acceptsRequestedSpace ? space : 'display-p3';
          return {
            getContextAttributes: () => ({ colorSpace: colour }),
            drawImage: (...args) => scratchCopies.push(args),
          };
        },
      };
    },
  };
  try {
    const photo = {
      width: 8,
      height: 6,
      getContext: () => ({ getContextAttributes: () => ({ colorSpace: 'display-p3' }) }),
    };
    assert.equal(gpu.setSourceImage(photo, 8, 6), true);
    assert.equal(fullUploads.length, 1);

    markSourceDirtyRect(photo, { x: 2, y: 1, w: 4, h: 3 });
    assert.equal(gpu.setSourceImage(photo, 8, 6), true);
    assert.deepEqual(requestedSpaces, ['display-p3']);
    assert.deepEqual(scratchCopies, [[photo, 2, 1, 4, 3, 0, 0, 4, 3]]);
    assert.equal(fullUploads.length, 1);
    assert.equal(partialUploads.length, 1);
    assert.deepEqual(partialUploads[0].slice(2, 4), [2, 1]);
    assert.equal(partialUploads[0].at(-1).width, 4);
    assert.equal(partialUploads[0].at(-1).height, 3);

    // Simulate a browser that returns a context but does not honour its colour-space option.
    photo.getContext = () => ({ getContextAttributes: () => ({ colorSpace: 'srgb' }) });
    acceptsRequestedSpace = false;
    markSourceDirtyRect(photo, { x: 2, y: 1, w: 4, h: 3 });
    assert.equal(gpu.setSourceImage(photo, 8, 6), true);
    assert.deepEqual(requestedSpaces, ['display-p3', 'srgb']);
    // Same-size full re-upload updates the existing texture in place (no GPU reallocation).
    assert.equal(fullUploads.length, 1);
    assert.equal(partialUploads.length, 2);
    assert.deepEqual(partialUploads.at(-1).slice(2, 4), [0, 0]);
    assert.equal(partialUploads.at(-1).at(-1), photo);
    assert.deepEqual(pixelStore.at(-1), [gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.BROWSER_DEFAULT_WEBGL]);
  } finally {
    if (originalDocument === undefined) delete globalThis.document;
    else globalThis.document = originalDocument;
  }
});

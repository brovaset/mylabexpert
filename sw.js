/**
 * Copyright 2018 Google Inc. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// If the loader is already loaded, just stop.
if (!self.define) {
  let registry = {};

  // Used for `eval` and `importScripts` where we can't get script URL by other means.
  // In both cases, it's safe to use a global var because those functions are synchronous.
  let nextDefineUri;

  const singleRequire = (uri, parentUri) => {
    uri = new URL(uri + ".js", parentUri).href;
    return registry[uri] || (
      
        new Promise(resolve => {
          if ("document" in self) {
            const script = document.createElement("script");
            script.src = uri;
            script.onload = resolve;
            document.head.appendChild(script);
          } else {
            nextDefineUri = uri;
            importScripts(uri);
            resolve();
          }
        })
      
      .then(() => {
        let promise = registry[uri];
        if (!promise) {
          throw new Error(`Module ${uri} didn’t register its module`);
        }
        return promise;
      })
    );
  };

  self.define = (depsNames, factory) => {
    const uri = nextDefineUri || ("document" in self ? document.currentScript.src : "") || location.href;
    if (registry[uri]) {
      // Module is already loading or loaded.
      return;
    }
    let exports = {};
    const require = depUri => singleRequire(depUri, uri);
    const specialDeps = {
      module: { uri },
      exports,
      require
    };
    registry[uri] = Promise.all(depsNames.map(
      depName => specialDeps[depName] || require(depName)
    )).then(deps => {
      factory(...deps);
      return exports;
    });
  };
}
define(['./workbox-7e5eb42b'], (function (workbox) { 'use strict';

  self.skipWaiting();
  workbox.clientsClaim();
  /**
   * The precacheAndRoute() method efficiently caches and responds to
   * requests for URLs in the manifest.
   * See https://goo.gl/S9QRab
   */
  workbox.precacheAndRoute([{
    "url": "registerSW.js",
    "revision": "560e9c8b15dfc236e5eb67c9951553c1"
  }, {
    "url": "placeholder.svg",
    "revision": "b501d7dff3280ac829c321fe854d99d0"
  }, {
    "url": "og.png",
    "revision": "c043064513a0bb5f6c6ef4894d7f5950"
  }, {
    "url": "manifest.webmanifest",
    "revision": "765291dc796f3f359f12b44ffecec1b2"
  }, {
    "url": "index.html",
    "revision": "96c9fdbfb748cf76c1545beb1239076e"
  }, {
    "url": "favicon.ico",
    "revision": "9f504444f85a5af2eef9264b02ae40be"
  }, {
    "url": "apple-touch-icon.png",
    "revision": "846a03e5ced6ac14f937f0a4e4443f8c"
  }, {
    "url": "icons/icon-512.png",
    "revision": "06e5946e1a34231e15dabac56f396db9"
  }, {
    "url": "icons/icon-192.png",
    "revision": "308e9b2e71d3b0a09a02a7367b6be77d"
  }, {
    "url": "assets/index-D5hvcwwq.js",
    "revision": null
  }, {
    "url": "assets/index-BHncgzmU.css",
    "revision": null
  }, {
    "url": "apple-touch-icon.png",
    "revision": "846a03e5ced6ac14f937f0a4e4443f8c"
  }, {
    "url": "favicon.ico",
    "revision": "9f504444f85a5af2eef9264b02ae40be"
  }, {
    "url": "og.png",
    "revision": "c043064513a0bb5f6c6ef4894d7f5950"
  }, {
    "url": "icons/icon-192.png",
    "revision": "308e9b2e71d3b0a09a02a7367b6be77d"
  }, {
    "url": "icons/icon-512.png",
    "revision": "06e5946e1a34231e15dabac56f396db9"
  }, {
    "url": "manifest.webmanifest",
    "revision": "765291dc796f3f359f12b44ffecec1b2"
  }], {});
  workbox.cleanupOutdatedCaches();
  workbox.registerRoute(new workbox.NavigationRoute(workbox.createHandlerBoundToURL("index.html")));

}));

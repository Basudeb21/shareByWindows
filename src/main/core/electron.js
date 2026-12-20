"use strict";

const modulejs = require("modulejs");

// Wraps Electron so other modules receive it through dependency injection
// (and can be given a mock in tests via modulejs.require(id, mocks)).
modulejs.define("electron", () => require("electron"));

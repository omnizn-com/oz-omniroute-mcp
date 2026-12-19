import { setLogSink } from "../src/log.js";

// Keep test output clean; tests that check logs install their own sink.
setLogSink(() => undefined);

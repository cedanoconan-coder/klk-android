// Loaded by the static KLK web app after Capacitor's Android bridge.
// registerPlugin creates the JS proxy for the native implementation that
// Capacitor discovers from this package's android/src/main metadata.
(function (global) {
  "use strict";
  if (global.Capacitor && typeof global.Capacitor.registerPlugin === "function") {
    global.KlkNearby = global.Capacitor.registerPlugin("KlkNearby");
  }
})(window);

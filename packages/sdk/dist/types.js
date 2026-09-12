"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SessionState = void 0;
var SessionState;
(function (SessionState) {
    SessionState[SessionState["NONE"] = 0] = "NONE";
    SessionState[SessionState["OPEN"] = 1] = "OPEN";
    SessionState[SessionState["SETTLED"] = 2] = "SETTLED";
    SessionState[SessionState["REFUNDED"] = 3] = "REFUNDED";
})(SessionState || (exports.SessionState = SessionState = {}));

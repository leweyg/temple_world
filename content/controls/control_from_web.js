var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
var __generator = (this && this.__generator) || function (thisArg, body) {
    var _ = { label: 0, sent: function() { if (t[0] & 1) throw t[1]; return t[1]; }, trys: [], ops: [] }, f, y, t, g = Object.create((typeof Iterator === "function" ? Iterator : Object).prototype);
    return g.next = verb(0), g["throw"] = verb(1), g["return"] = verb(2), typeof Symbol === "function" && (g[Symbol.iterator] = function() { return this; }), g;
    function verb(n) { return function (v) { return step([n, v]); }; }
    function step(op) {
        if (f) throw new TypeError("Generator is already executing.");
        while (g && (g = 0, op[0] && (_ = 0)), _) try {
            if (f = 1, y && (t = op[0] & 2 ? y["return"] : op[0] ? y["throw"] || ((t = y["return"]) && t.call(y), 0) : y.next) && !(t = t.call(y, op[1])).done) return t;
            if (y = 0, t) op = [op[0] & 2, t.value];
            switch (op[0]) {
                case 0: case 1: t = op; break;
                case 4: _.label++; return { value: op[1], done: false };
                case 5: _.label++; y = op[1]; op = [0]; continue;
                case 7: op = _.ops.pop(); _.trys.pop(); continue;
                default:
                    if (!(t = _.trys, t = t.length > 0 && t[t.length - 1]) && (op[0] === 6 || op[0] === 2)) { _ = 0; continue; }
                    if (op[0] === 3 && (!t || (op[1] > t[0] && op[1] < t[3]))) { _.label = op[1]; break; }
                    if (op[0] === 6 && _.label < t[1]) { _.label = t[1]; t = op; break; }
                    if (t && _.label < t[2]) { _.label = t[2]; _.ops.push(op); break; }
                    if (t[2]) _.ops.pop();
                    _.trys.pop(); continue;
            }
            op = body.call(thisArg, _);
        } catch (e) { op = [6, e]; y = 0; } finally { f = t = 0; }
        if (op[0] & 5) throw op[1]; return { value: op[0] ? op[1] : void 0, done: true };
    }
};
var __spreadArray = (this && this.__spreadArray) || function (to, from, pack) {
    if (pack || arguments.length === 2) for (var i = 0, l = from.length, ar; i < l; i++) {
        if (ar || !(i in from)) {
            if (!ar) ar = Array.prototype.slice.call(from, 0, i);
            ar[i] = from[i];
        }
    }
    return to.concat(ar || Array.prototype.slice.call(from));
};
import * as THREE from 'three';
import { ControllerStream, ControllerMode } from '../controls/temple_controls.js';
var ControlFromWeb = /** @class */ (function () {
    function ControlFromWeb(domElement, controlGroup, tryDropHeldObject, requestInputFrame) {
        if (tryDropHeldObject === void 0) { tryDropHeldObject = function () { return false; }; }
        if (requestInputFrame === void 0) { requestInputFrame = function () { }; }
        var _this_1 = this;
        this.tryDropHeldObject = tryDropHeldObject;
        this.requestInputFrame = requestInputFrame;
        this.unitRadiusPixels = 100.0;
        this.touchIds = new Set();
        this.isTwoTouch = false;
        this.relativeLook = new ControllerStream();
        this.mouseFocusId = -224;
        this.mouseFocusPosition = new THREE.Vector2();
        this.spaceDown = false;
        this.flyModifierEvent = new ControllerStream();
        this.wheelId = -223;
        this.wheelStopTimer = null;
        this.wheelIdleMilliseconds = 120;
        this.mouseCapturePending = false;
        this.mouseCaptureWanted = false;
        this.suppressCaptureContextMenu = false;
        this.suppressCaptureDoubleClick = false;
        this.hasClicked = false;
        this.rightClickExitCount = 0;
        this.rightClickExitPending = false;
        this.keysId = -222; //"keys";
        this.keysDirByKey = {
            'a': new THREE.Vector3(-1, 0, 0),
            'd': new THREE.Vector3(1, 0, 0),
            'w': new THREE.Vector3(0, -1, 0),
            's': new THREE.Vector3(0, 1, 0),
        };
        this.keyToggles = {
            '`': "devmenu",
            '~': "devmenu"
        };
        this.keysDown = {};
        this.domElement = domElement;
        this.controlGroup = controlGroup;
        this.domElement.style.touchAction = "none"; // disables default scroll
        this.unitRadiusPixels = 100.0;
        // mouseup, mousedown.
        this.listenWithPointer('pointerdown', this.onPointerDown);
        this.listenWithPointer('pointermove', this.onPointerMove);
        this.listenWithPointer('pointerup', this.onPointerUp);
        this.listenWithPointer('pointerleave', this.onPointerDone);
        this.listenWithPointer('pointerout', this.onPointerDone);
        this.listenWithPointer('pointercancel', this.onPointerDone);
        this.listenWithKeyboard('keydown', this.onKeyDown, true);
        this.listenWithKeyboard('keyup', this.onKeyUp, true);
        this.listenWithKeyboard('focusout', this.onKeyFocusOut, true);
        document.addEventListener('mousedown', function (ev) { return _this_1.onMouseDown(ev); }, true);
        document.addEventListener('mouseup', function (ev) {
            if (ev.button === 0)
                _this_1.stopMouseFocus();
        });
        document.addEventListener('contextmenu', function (ev) {
            if (ev.target !== _this_1.domElement && !_this_1.isMouseCaptured && !_this_1.suppressCaptureContextMenu)
                return;
            ev.preventDefault();
            // Keep this set until the next press: platforms may deliver the
            // context menu on press or release, after the lock has already ended.
            if (_this_1.suppressCaptureContextMenu)
                return;
            // Touch long-press is not a request for mouse capture.
            if (_this_1.touchIds.size === 0 && ev.pointerType !== 'touch') {
                _this_1.onSecondaryAction(false);
            }
        });
        this.domElement.addEventListener('dblclick', function (ev) {
            ev.preventDefault();
            // A double-click that entered capture must not immediately exit it.
            if (_this_1.suppressCaptureDoubleClick) {
                _this_1.suppressCaptureDoubleClick = false;
                return;
            }
            if (_this_1.touchIds.size === 0)
                void _this_1.toggleMouseCapture();
        });
        document.addEventListener('mousemove', function (ev) { return _this_1.onCapturedMouseMove(ev); });
        document.addEventListener('wheel', function (ev) { return _this_1.onWheel(ev); }, { passive: false });
        window.addEventListener('blur', function () { return _this_1.clearDesktopInput(); });
        document.addEventListener('visibilitychange', function () {
            if (document.hidden)
                _this_1.clearDesktopInput();
        });
        document.addEventListener('pointerlockchange', function () {
            if (!_this_1.isMouseCaptured && _this_1.rightClickExitPending) {
                _this_1.rightClickExitCount++;
                _this_1.rightClickExitPending = false;
            }
            var preserveFocus = _this_1.isMouseCaptured && _this_1.mouseCaptureWanted;
            if (!preserveFocus)
                _this_1.stopMouseFocus(true);
            _this_1.stopWheel();
            _this_1.mouseCapturePending = false;
            if (_this_1.isMouseCaptured && !_this_1.mouseCaptureWanted) {
                document.exitPointerLock();
                return;
            }
            if (!_this_1.isMouseCaptured)
                _this_1.mouseCaptureWanted = false;
            // Clear drag sticks when entering or leaving relative mouse control.
            for (var _i = 0, _a = __spreadArray([], _this_1.controlGroup.getActives(), true); _i < _a.length; _i++) {
                var stream = _a[_i];
                if (stream.rawId === _this_1.keysId || _this_1.touchIds.has(stream.rawId))
                    continue;
                if (preserveFocus && stream.rawId === _this_1.mouseFocusId) {
                    // Continue the same gesture using relative input, without
                    // carrying an unlocked drag-stick offset into captured aim.
                    stream.unitCurrent.set(0, 0, 0);
                    stream.rawDelta.set(0, 0, 0);
                    continue;
                }
                stream.isDown = false;
                stream.isStart = false;
                stream.isEnd = true;
                stream.isGestureDrag = true;
                _this_1.controlGroup.onControllerEvent(stream);
                _this_1.controlGroup.endStream(stream);
            }
            _this_1.updateInputStatus();
        });
        document.addEventListener('pointerlockerror', function () {
            _this_1.rightClickExitPending = false;
            _this_1.mouseCapturePending = false;
            _this_1.mouseCaptureWanted = false;
            _this_1.stopMouseFocus(true);
            _this_1.updateInputStatus();
        });
        this.updateInputStatus();
        this.domElement.addEventListener('touchstart', function (ev) { return ev.preventDefault(); });
    }
    Object.defineProperty(ControlFromWeb.prototype, "isRightClickReleasePending", {
        get: function () {
            return this.rightClickExitPending;
        },
        enumerable: false,
        configurable: true
    });
    Object.defineProperty(ControlFromWeb.prototype, "isMouseCaptured", {
        get: function () {
            return document.pointerLockElement === this.domElement;
        },
        enumerable: false,
        configurable: true
    });
    ControlFromWeb.prototype.updateInputStatus = function () {
        var status = document.getElementById('controls-input-status');
        if (status) {
            status.textContent = this.touchIds.size > 0
                ? (this.isTwoTouch ? '(two touch)' : '(one touch)')
                : (this.rightClickExitCount >= 2 ? ''
                    : (this.isMouseCaptured ? '(right-click to exit)' : (this.hasClicked ? '(hold to focus)' : '')));
        }
    };
    ControlFromWeb.prototype.toggleMouseCapture = function () {
        return __awaiter(this, void 0, void 0, function () {
            var error_1;
            return __generator(this, function (_a) {
                switch (_a.label) {
                    case 0:
                        if (this.isMouseCaptured || this.mouseCapturePending) {
                            this.mouseCaptureWanted = false;
                            this.stopWheel();
                            this.stopMouseFocus(true);
                            if (this.isMouseCaptured)
                                document.exitPointerLock();
                            return [2 /*return*/];
                        }
                        this.mouseCapturePending = true;
                        this.mouseCaptureWanted = true;
                        _a.label = 1;
                    case 1:
                        _a.trys.push([1, 3, , 4]);
                        return [4 /*yield*/, this.domElement.requestPointerLock()];
                    case 2:
                        _a.sent();
                        return [3 /*break*/, 4];
                    case 3:
                        error_1 = _a.sent();
                        this.mouseCapturePending = false;
                        this.mouseCaptureWanted = false;
                        this.stopMouseFocus(true);
                        this.updateInputStatus();
                        return [3 /*break*/, 4];
                    case 4: return [2 /*return*/];
                }
            });
        });
    };
    ControlFromWeb.prototype.onMouseDown = function (event) {
        if (event.button === 0 || event.button === 2) {
            this.hasClicked = true;
            this.updateInputStatus();
        }
        this.suppressCaptureContextMenu = false;
        if (event.button === 0 && !event.ctrlKey
            && (event.target === this.domElement || this.isMouseCaptured)) {
            event.preventDefault();
            if (event.detail !== 2)
                this.suppressCaptureDoubleClick = false;
            var requestCapture = !this.isMouseCaptured && !this.mouseCapturePending;
            if (!this.isMouseCaptured) {
                // The entry press is a real focus hold, even while mouse capture
                // is pending. Repeated presses must not cancel the capture request.
                this.suppressCaptureDoubleClick = true;
            }
            if (!this.findStreamById(this.mouseFocusId)) {
                var stream = this.controlGroup.beginStream();
                stream.rawId = this.mouseFocusId;
                stream.isCaptureEntryFocus = requestCapture;
                stream.isStart = true;
                stream.isDown = true;
                stream.rawRange.set(1, 1, 0);
                stream.rawInitial.set(0.75, 0.25, 0); // focus quadrant
                stream.unitCurrent.set(0, 0, 0);
                this.mouseFocusPosition.set(event.clientX, event.clientY);
                this.controlGroup.onControllerEvent(stream);
                stream.isStart = false;
            }
            if (requestCapture)
                void this.toggleMouseCapture();
            return;
        }
        var isSecondary = event.button === 2 || (event.button === 0 && event.ctrlKey);
        if (!isSecondary || (event.target !== this.domElement
            && !this.isMouseCaptured && !this.mouseCapturePending))
            return;
        event.preventDefault();
        // Locked input need not produce a contextmenu event. Handle the button
        // directly, including a right press while another mouse button is held.
        this.onSecondaryAction();
    };
    ControlFromWeb.prototype.onSecondaryAction = function (fromMouseDown) {
        if (fromMouseDown === void 0) { fromMouseDown = true; }
        this.hasClicked = true;
        this.updateInputStatus();
        // One action per physical right-click, even if contextmenu arrives later.
        this.suppressCaptureContextMenu = fromMouseDown;
        // Input-level escape ladder: drop first, release capture on the next
        // right-click, then resume toggling capture. Never leave "sticky" holding:
        // cancel the left-click gesture so its eventual release cannot re-grab.
        this.stopMouseFocus(true);
        if (this.tryDropHeldObject()) {
            for (var _i = 0, _a = this.controlGroup.getActives(); _i < _a.length; _i++) {
                var stream = _a[_i];
                if (stream.mode === ControllerMode.Aim || stream.mode === ControllerMode.RotatingObject
                    || stream.mode === ControllerMode.PushingObject) {
                    // Also neutralize an overlapping touch focus/object gesture.
                    stream.mode = ControllerMode.None;
                    stream.unitCurrent.set(0, 0, 0);
                }
            }
            return;
        }
        if (this.isMouseCaptured)
            this.rightClickExitPending = true;
        void this.toggleMouseCapture();
    };
    ControlFromWeb.prototype.stopMouseFocus = function (cancelled) {
        if (cancelled === void 0) { cancelled = false; }
        var stream = this.findStreamById(this.mouseFocusId);
        if (!stream)
            return;
        stream.isDown = false;
        stream.isStart = false;
        stream.isEnd = true;
        stream.isGestureTap = !stream.isGestureDrag;
        // Losing capture/focus must not pick up or drop an object.
        if (cancelled)
            stream.mode = ControllerMode.None;
        this.controlGroup.onControllerEvent(stream);
        this.controlGroup.endStream(stream);
    };
    ControlFromWeb.prototype.setSpaceDown = function (down) {
        if (this.spaceDown === down)
            return;
        this.spaceDown = down;
        this.controlGroup.isFlyModifierHeld = down;
        for (var _i = 0, _a = [this.keysId, this.wheelId]; _i < _a.length; _i++) {
            var id = _a[_i];
            var stream = this.findStreamById(id);
            if (!stream || stream.isButton)
                continue;
            stream.isFlying = down;
            stream.mode = down ? ControllerMode.Fly : ControllerMode.Walk;
            stream.isStart = false;
            this.controlGroup.onControllerEvent(stream);
        }
        // Notify even when Space is held without WASD or scroll input.
        this.controlGroup.onControllerEvent(this.flyModifierEvent);
    };
    ControlFromWeb.prototype.onCapturedMouseMove = function (event) {
        var _a;
        // Hover is activity too, even without pointer lock or an active gesture.
        // Let the game clock schedule the input frame and its short idle tail.
        this.requestInputFrame();
        var focus = this.findStreamById(this.mouseFocusId);
        if (focus) {
            var dx = this.isMouseCaptured ? event.movementX : event.clientX - this.mouseFocusPosition.x;
            var dy = this.isMouseCaptured ? event.movementY : event.clientY - this.mouseFocusPosition.y;
            this.mouseFocusPosition.set(event.clientX, event.clientY);
            focus.rawDelta.set(dx, dy, 0);
            focus.rawLengthPath += Math.hypot(dx, dy);
            focus.isGestureDrag = focus.rawLengthPath > 30;
            if (!this.isMouseCaptured || focus.mode === ControllerMode.RotatingObject) {
                focus.unitCurrent.x += dx / this.unitRadiusPixels;
                focus.unitCurrent.y += dy / this.unitRadiusPixels;
                focus.unitCurrent.clampLength(0, 1);
                this.controlGroup.onControllerEvent(focus);
                return;
            }
        }
        if (!this.isMouseCaptured)
            return;
        var look = this.relativeLook;
        look.resetStream();
        look.mode = focus ? ControllerMode.Aim : ControllerMode.Look;
        look.isRelativeLook = true;
        look.isCaptureEntryFocus = (_a = focus === null || focus === void 0 ? void 0 : focus.isCaptureEntryFocus) !== null && _a !== void 0 ? _a : false;
        look.rawDelta.set(event.movementX, event.movementY, 0);
        this.controlGroup.onControllerEvent(look);
    };
    ControlFromWeb.prototype.onWheel = function (event) {
        var _this_1 = this;
        if (event.target !== this.domElement && !this.isMouseCaptured)
            return;
        // Trackpad pinch gestures are reported as Ctrl+wheel.
        if (event.ctrlKey)
            return;
        event.preventDefault();
        if (event.deltaX === 0 && event.deltaY === 0)
            return;
        var existing = this.findStreamById(this.wheelId);
        var stream = existing || this.controlGroup.beginStream();
        stream.rawId = this.wheelId;
        stream.isFlying = this.spaceDown;
        stream.isStart = !existing;
        stream.isEnd = false;
        stream.isDown = true;
        // Use the same lower-left movement stick as WASD, independent of
        // cursor location, other active sticks, and held-object controls.
        stream.rawRange.set(1, 1, 0);
        stream.rawInitial.set(0.25, 0.75, 0);
        var pixelsPerUnit = event.deltaMode === 1 ? 16
            : event.deltaMode === 2 ? this.domElement.clientHeight : 1;
        stream.unitCurrent.set(event.deltaX, event.deltaY, 0)
            .multiplyScalar(pixelsPerUnit / this.unitRadiusPixels);
        stream.unitLen = stream.unitCurrent.length();
        if (stream.unitLen > 1)
            stream.unitCurrent.normalize();
        // Apply after clamping so even a full scroll stick moves sixteen times faster.
        stream.unitCurrent.multiplyScalar(-16);
        this.controlGroup.onControllerEvent(stream);
        if (this.wheelStopTimer !== null)
            clearTimeout(this.wheelStopTimer);
        this.wheelStopTimer = setTimeout(function () { return _this_1.stopWheel(); }, this.wheelIdleMilliseconds);
    };
    ControlFromWeb.prototype.stopWheel = function () {
        if (this.wheelStopTimer !== null)
            clearTimeout(this.wheelStopTimer);
        this.wheelStopTimer = null;
        var stream = this.findStreamById(this.wheelId);
        if (!stream)
            return;
        stream.isStart = false;
        stream.isEnd = true;
        stream.isDown = false;
        stream.unitCurrent.set(0, 0, 0);
        this.controlGroup.onControllerEvent(stream);
        this.controlGroup.endStream(stream);
    };
    ControlFromWeb.prototype.finishTouch = function (event) {
        this.touchIds.delete(event.pointerId);
        if (this.touchIds.size === 0)
            this.isTwoTouch = false;
        this.updateInputStatus();
    };
    ControlFromWeb.prototype.doPreventDefault = function (ev) {
        ev.preventDefault();
    };
    ControlFromWeb.prototype.listenWith = function (name, method, isDocLevel) {
        if (isDocLevel === void 0) { isDocLevel = false; }
        var callback = method.bind(this);
        var _this = this;
        function pointerCallback(ev) {
            // Canceling pointerdown suppresses compatibility mouse events.
            // Mouse presses must reach the document-level focus/exit handlers.
            var pointer = ev;
            if (!(name === 'pointerdown' && pointer.pointerType === 'mouse')) {
                ev.preventDefault();
            }
            callback(ev);
        }
        ;
        if (!isDocLevel) {
            this.domElement.addEventListener(name, pointerCallback);
        }
        else {
            document.addEventListener(name, pointerCallback);
        }
    };
    ControlFromWeb.prototype.listenWithPointer = function (name, method, isDocLevel) {
        if (isDocLevel === void 0) { isDocLevel = false; }
        var callback = method.bind(this);
        var wrapper = (function (ev) {
            callback(ev);
        });
        this.listenWith(name, wrapper, isDocLevel);
    };
    ControlFromWeb.prototype.listenWithKeyboard = function (name, method, isDocLevel) {
        if (isDocLevel === void 0) { isDocLevel = false; }
        var callback = method.bind(this);
        var wrapper = (function (ev) {
            callback(ev);
        });
        this.listenWith(name, wrapper, isDocLevel);
    };
    ControlFromWeb.prototype.findStreamById = function (id) {
        var actives = this.controlGroup.getActives();
        console.assert(Array.isArray(actives));
        for (var i in actives) {
            var str = actives[i];
            if (str.rawId == id) {
                return str;
            }
        }
        return null;
    };
    ControlFromWeb.prototype.ensureStreamById = function (id) {
        var str = this.findStreamById(id);
        if (str)
            return str;
        return this.controlGroup.beginStream();
    };
    ControlFromWeb.prototype.cleanStream = function (str) {
        if (str != null) {
            this.controlGroup.endStream(str);
        }
        return this.controlGroup.beginStream();
    };
    ControlFromWeb.prototype.updateStreamFromPointer = function (stream, event, isStart, isEnd) {
        if (isStart === void 0) { isStart = false; }
        if (isEnd === void 0) { isEnd = false; }
        stream.rawId = event.pointerId;
        if (isStart) {
            // TODO: close previous stream
            stream.resetStream();
            stream.isTouch = event.pointerType === 'touch';
        }
        stream.rawPrevious.copy(stream.rawCurrent);
        // main coordinate transfer from HTML-DOM happens here:
        stream.rawCurrent.set(event.offsetX, event.offsetY, 0);
        stream.rawRange.set(this.domElement.scrollWidth, this.domElement.scrollHeight, 0);
        // Configure other properties:
        stream.isStart = isStart;
        stream.isEnd = isEnd;
        if (isStart) {
            stream.rawInitial.copy(stream.rawCurrent);
            stream.rawPrevious.copy(stream.rawCurrent);
            stream.rawDelta.set(0, 0, 0);
            stream.rawLengthPath = 0;
            stream.isGestureStart = true;
        }
        else { // end or update:
            stream.rawDelta.copy(stream.rawCurrent);
            stream.rawDelta.sub(stream.rawPrevious);
            var rawStep = stream.rawDelta.length();
            //console.log("RawStep=" + rawStep);
            stream.rawLengthPath += rawStep;
            var distForDrag = 30.0;
            if (stream.isGestureStart) {
                //console.log("stream.rawLengthPath  = " + stream.rawLengthPath );
                if (stream.rawLengthPath > distForDrag) {
                    //console.log("Drag started.")
                    stream.isGestureStart = false;
                    stream.isGestureDrag = true;
                }
                else {
                    //console.log("Drag not started yet.")
                }
                // if long time -> isGestureHold
            }
            if (isEnd) {
                //console.log("END: stream.rawLengthPath  = " + stream.rawLengthPath );
                stream.isGestureTap = !stream.isGestureDrag;
                stream.isGestureStart = false;
            }
        }
        stream.unitCurrent.copy(stream.rawCurrent);
        stream.unitCurrent.sub(stream.rawInitial);
        stream.rawLengthCurrent = stream.unitCurrent.length();
        stream.unitCurrent.multiplyScalar(1.0 / this.unitRadiusPixels);
        stream.rawPrevious.copy(stream.rawCurrent);
        var unitLen = stream.unitCurrent.length();
        if (unitLen > 1.0) {
            stream.unitCurrent.multiplyScalar(1.0 / unitLen);
        }
    };
    ControlFromWeb.prototype.onPointerDown = function (event) {
        if (event.pointerType === 'mouse')
            return;
        if (event.pointerType === 'touch') {
            this.touchIds.add(event.pointerId);
            if (this.touchIds.size >= 2)
                this.isTwoTouch = true;
            this.updateInputStatus();
        }
        var id = event.pointerId;
        var cur = this.ensureStreamById(id);
        this.updateStreamFromPointer(cur, event, true);
        cur.isDown = true;
        event.target.setPointerCapture(event.pointerId);
        this.controlGroup.onControllerEvent(cur);
    };
    ControlFromWeb.prototype.onPointerMove = function (event) {
        if (this.isMouseCaptured && event.pointerType === 'mouse')
            return;
        var id = event.pointerId;
        var cur = this.findStreamById(id);
        if (!cur)
            return;
        this.updateStreamFromPointer(cur, event);
        this.controlGroup.onControllerEvent(cur);
    };
    ControlFromWeb.prototype.onPointerUp = function (event) {
        this.finishTouch(event);
        var id = event.pointerId;
        var cur = this.findStreamById(id);
        if (!cur)
            return;
        cur.isDown = false;
        this.updateStreamFromPointer(cur, event, false, true);
        this.controlGroup.onControllerEvent(cur);
        this.controlGroup.endStream(cur);
    };
    ControlFromWeb.prototype.onPointerDone = function (event) {
        if (event.type !== 'pointercancel' && this.domElement.hasPointerCapture(event.pointerId))
            return;
        this.finishTouch(event);
        var id = event.pointerId;
        var cur = this.findStreamById(id);
        if (!cur)
            return;
        if (cur.isDown || cur.isStart) {
            // continue
        }
        else {
            return; // drop event
        }
        cur.isDown = false;
        cur.isEnd = true;
        cur.isStart = false;
        // not valid: this.updateStreamFromPointer(cur, event, false, true);
        this.controlGroup.onControllerEvent(cur);
        this.controlGroup.endStream(cur);
    };
    ControlFromWeb.prototype.findAnyKeyDown = function () {
        for (var k in this.keysDown) {
            if (this.keysDown[k]) {
                return k;
            }
        }
        return null;
    };
    ControlFromWeb.prototype.updateKeyState = function (key, isDown, isForce) {
        if (isDown === void 0) { isDown = false; }
        if (isForce === void 0) { isForce = true; }
        //var key = ("" + keyRaw).toLowerCase();
        var keepSignal = false;
        var isButton = false;
        if (key in this.keyToggles) {
            //var cur = this.ensureStreamById(this.keysId);
            key = this.keyToggles[key];
            keepSignal = true;
            isButton = true;
        }
        if (key in this.keysDirByKey) {
            keepSignal = true;
        }
        if (!keepSignal) {
            return; // ignore this key
        }
        var wasDown = this.keysDown[key];
        if ((wasDown == isDown) && (!isForce)) {
            return; // no change
        }
        var wasAnyDown = (this.findAnyKeyDown() != null);
        this.keysDown[key] = isDown;
        //console.log("Key[" + key + "]=" + isDown);
        var isAnyDown = (this.findAnyKeyDown() != null);
        var cur = this.ensureStreamById(this.keysId);
        {
            // update the cursor:
            cur.rawId = this.keysId;
            cur.isKeyboard = true;
            cur.isDown = isAnyDown;
            cur.isStart = (isAnyDown && (!wasAnyDown));
            cur.isEnd = ((!isAnyDown) && wasAnyDown);
            cur.isButton = isButton;
            cur.isFlying = this.spaceDown;
            cur.rawCurrent.set(0, 0, 0);
            if (!isButton) {
                for (var k in this.keysDown) {
                    if (!this.keysDown[k])
                        continue;
                    var dir = this.keysDirByKey[k];
                    cur.rawCurrent.add(dir);
                }
                cur.unitCurrent.copy(cur.rawCurrent);
                cur.unitLen = cur.unitCurrent.length();
                if (cur.unitLen > 0.1) {
                    cur.unitCurrent.normalize();
                    console.assert(!cur.isEnd);
                }
                // This is a equivalent touch setup:
                cur.rawRange.set(1, 1, 1); // 0~1 pixel range
                cur.rawCurrent.set(0.25, 0.75, 0.25); // bottom left corner
                cur.rawInitial.copy(cur.rawCurrent);
            }
        }
        //console.log("Start=" + cur.isStart + " End=" + cur.isEnd);
        this.controlGroup.onControllerEvent(cur);
        if (cur.isEnd) {
            this.controlGroup.endStream(cur);
        }
    };
    ControlFromWeb.prototype.onKeyDown = function (event) {
        if (event.code === 'Space' || event.key === ' ') {
            this.setSpaceDown(true);
            return;
        }
        var id = event.key;
        this.updateKeyState(id, true);
    };
    ControlFromWeb.prototype.onKeyUp = function (event) {
        if (event.code === 'Space' || event.key === ' ') {
            this.setSpaceDown(false);
            return;
        }
        var id = event.key;
        this.updateKeyState(id, false);
    };
    ControlFromWeb.prototype.clearDesktopInput = function () {
        this.stopMouseFocus(true);
        this.stopWheel();
        for (var _i = 0, _a = Object.keys(this.keysDown); _i < _a.length; _i++) {
            var key = _a[_i];
            if (this.keysDown[key])
                this.updateKeyState(key, false);
        }
        this.setSpaceDown(false);
    };
    ControlFromWeb.prototype.onKeyFocusOut = function (event) {
        this.clearDesktopInput();
    };
    return ControlFromWeb;
}());
export { ControlFromWeb };

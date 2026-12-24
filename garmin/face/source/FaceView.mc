import Toybox.Application;
import Toybox.Graphics;
import Toybox.Lang;
import Toybox.Math;
import Toybox.System;
import Toybox.Time;
import Toybox.Time.Gregorian;
import Toybox.WatchUi;

//! Date, time, the next session, the race; and the sessions of the day as a ring around the edge: from 12 o'clock,
//! length = time, thickness = intensity, bright = to do, dim = done. No seconds: nothing moves between minutes.
class FaceView extends WatchUi.WatchFace {
    private const AMOLED_WIDTH = 360;

    private var _plan as Dictionary?;
    private var _code as String?;
    private var _digits as FontResource;
    private var _thin as FontResource;
    private var _asleep as Boolean = false;
    //! Always-on AMOLED screens burn in: asleep they only get a thin, dim time that moves every minute.
    private var _burnsIn as Boolean;
    private var _colors as Dictionary;

    function initialize() {
        WatchFace.initialize();
        var settings = System.getDeviceSettings();
        _burnsIn = settings has :requiresBurnInProtection && settings.requiresBurnInProtection;
        _digits = WatchUi.loadResource(Rez.Fonts.Digits) as FontResource;
        _thin = WatchUi.loadResource(Rez.Fonts.Thin) as FontResource;
        _colors = palette(settings.screenWidth >= AMOLED_WIDTH);
        reload();
    }

    //! [to do, done] per sport. AMOLED: the app's sport colours, lifted for black. The rest: the nearest of the 64
    //! colours of the screen, chosen by hand because the automatic one confuses swimming and running.
    private function palette(amoled as Boolean) as Dictionary {
        if (amoled) {
            return {
                "swim" => [0x4DA3F0, 0x1D4A74], "bike" => [0x9B83F0, 0x473A78], "run" => [0x2CC4BC, 0x0D5A56],
                "brick" => [0xD070BE, 0x64305A], "strength" => [0xA3ADBB, 0x3C434D], "mobility" => [0xCC9F67, 0x5E492C],
                "other" => [0xE87BA8, 0x70344D],
                :done => 0x3DBE7C, :main => 0xFFFFFF, :soft => 0xA9B0BB, :track => 0x2A303A
            };
        }
        return {
            "swim" => [0x00AAFF, 0x0055AA], "bike" => [0xAA55FF, 0x5500AA], "run" => [0x00FFAA, 0x005555],
            "brick" => [0xFF55AA, 0xAA0055], "strength" => [0xAAAAAA, 0x555555], "mobility" => [0xFFAA55, 0xAA5500],
            "other" => [0xFF55FF, 0xAA00AA],
            :done => 0x55FF55, :main => 0xFFFFFF, :soft => 0xAAAAAA, :track => 0x555555
        };
    }

    function reload() as Void {
        _plan = Storage.getValue("plan") as Dictionary?;
        _code = Storage.getValue("code") as String?;
    }

    function onShow() as Void {
        (Application.getApp() as RoadToApp).wake();
    }

    function onEnterSleep() as Void {
        _asleep = true;
        WatchUi.requestUpdate();
    }

    function onExitSleep() as Void {
        _asleep = false;
        WatchUi.requestUpdate();
    }

    function onUpdate(dc as Dc) as Void {
        dc.setColor(Graphics.COLOR_BLACK, Graphics.COLOR_BLACK);
        dc.clear();
        var clock = System.getClockTime();
        var w = dc.getWidth();
        if (_asleep && _burnsIn) {
            var shift = 4 * (clock.min % 5 - 2);
            dc.setColor(0xAAAAAA, Graphics.COLOR_TRANSPARENT);
            center(dc, w / 2 + shift, w / 2 + 4 * (clock.min % 3 - 1), _thin, timeText(clock));
            return;
        }
        if (dc has :setAntiAlias) {
            dc.setAntiAlias(true);
        }

        var now = Time.now();
        var info = Gregorian.info(now, Time.FORMAT_SHORT);
        var today = Plan.dayNumber(info.year as Number, info.month as Number, info.day as Number);
        dc.setColor(_colors[:soft] as Number, Graphics.COLOR_TRANSPARENT);
        center(dc, w / 2, (w * 0.17).toNumber(), Graphics.FONT_XTINY,
            Plan.WEEKDAYS[(info.day_of_week as Number) - 1] + " " + info.day + " " + Plan.MONTHS[(info.month as Number) - 1]);
        dc.setColor(_colors[:main] as Number, Graphics.COLOR_TRANSPARENT);
        center(dc, w / 2, (w * 0.345).toNumber(), _digits, timeText(clock));

        var plan = _plan;
        if (plan == null) {
            var code = _code;
            drawLines(dc, code == null
                ? [["Buscando el móvil", :main], ["", :main], ["Abre Garmin Connect", :soft]]
                : [["Código para RoadTo", :soft], [Plan.spaced(code), :main], ["Escríbelo en la app", :soft]]);
            return;
        }
        drawRing(dc, Plan.sessionsOn(plan, today));
        drawLines(dc, Plan.lines(plan, today, clock.hour * 60 + clock.min));
        dc.setColor(_colors[:soft] as Number, Graphics.COLOR_TRANSPARENT);
        drawFitted(dc, (w * 0.86).toNumber(), [Graphics.FONT_XTINY], Plan.foot(plan, today, now.value()));
    }

    private function timeText(clock as System.ClockTime) as String {
        var hour = clock.hour;
        if (System.getDeviceSettings().is24Hour) {
            return hour.format("%02d") + ":" + clock.min.format("%02d");
        }
        hour = hour % 12;
        return (hour == 0 ? 12 : hour) + ":" + clock.min.format("%02d");
    }

    private function center(dc as Dc, x as Number, y as Number, font as FontType, text as String) as Void {
        dc.drawText(x, y, font, text, Graphics.TEXT_JUSTIFY_CENTER | Graphics.TEXT_JUSTIFY_VCENTER);
    }

    //! Session, title and detail, one under the other from the middle of the screen.
    private function drawLines(dc as Dc, lines as Array<Array>) as Void {
        var fonts = [[Graphics.FONT_TINY, Graphics.FONT_XTINY], [Graphics.FONT_SMALL, Graphics.FONT_TINY, Graphics.FONT_XTINY], [Graphics.FONT_XTINY]] as Array<Array<FontDefinition> >;
        var top = (dc.getWidth() * 0.485).toNumber();
        for (var i = 0; i < lines.size(); i++) {
            var height = dc.getFontHeight(fonts[i][0]);
            var key = lines[i][1];
            var color = _colors[key];
            if (color instanceof Array) {
                color = color[0];
            }
            // A sport newer than this version of the face.
            dc.setColor(color == null ? Graphics.COLOR_WHITE : color as Number, Graphics.COLOR_TRANSPARENT);
            var width = drawFitted(dc, top + height / 2, fonts[i], lines[i][0] as String);
            if (key == :done) {
                drawCheck(dc, dc.getWidth() / 2 - width / 2 - height / 2, top + height / 2, height / 5);
            }
            top += height;
        }
    }

    //! Draws the text in the biggest font that fits between the ring at that height, else shorter. Returns its width.
    private function drawFitted(dc as Dc, y as Number, fonts as Array<FontDefinition>, text as String) as Number {
        var w = dc.getWidth();
        var inner = w / 2 - ringWidth(w) - w / 50;
        var font = fonts[0];
        for (var i = 0; i < fonts.size(); i++) {
            font = fonts[i];
            if (dc.getTextWidthInPixels(text, font) <= room(inner, w, y, dc.getFontHeight(font))) {
                break;
            }
        }
        var limit = room(inner, w, y, dc.getFontHeight(font));
        while (dc.getTextWidthInPixels(text, font) > limit && text.length() > 0) {
            text = Plan.shorter(text);
        }
        center(dc, w / 2, y, font, text);
        return dc.getTextWidthInPixels(text, font);
    }

    //! Width inside the ring for a line of text centred at y (font heights include some air: 70 % is ink).
    private function room(inner as Number, w as Number, y as Number, height as Number) as Number {
        var dy = (y - w / 2).abs() + height * 0.35;
        return dy >= inner ? 0 : (2 * Math.sqrt(inner * inner - dy * dy)).toNumber();
    }

    private function ringWidth(w as Number) as Number {
        return w / 18;
    }

    private function drawCheck(dc as Dc, x as Number, y as Number, size as Number) as Void {
        dc.setPenWidth(dc.getWidth() / 100);
        dc.drawLine(x - size, y, x - size / 3, y + size * 2 / 3);
        dc.drawLine(x - size / 3, y + size * 2 / 3, x + size, y - size * 2 / 3);
    }

    private function drawRing(dc as Dc, sessions as Array<Dictionary>?) as Void {
        var w = dc.getWidth();
        var outer = w / 2 - 1;
        if (sessions == null || sessions.size() == 0) {
            dc.setColor(_colors[:track] as Number, Graphics.COLOR_TRANSPARENT);
            dc.setPenWidth(w / 100);
            dc.drawCircle(w / 2, w / 2, outer - w / 200);
            return;
        }
        var angle = 0;
        for (var i = 0; i < sessions.size(); i++) {
            var pair = _colors[sessions[i]["sport"]] as Array<Number>?;
            dc.setColor(pair == null ? Graphics.COLOR_WHITE : pair[sessions[i]["done"] == true ? 1 : 0], Graphics.COLOR_TRANSPARENT);
            var ring = sessions[i]["ring"] as Array<Number>;
            for (var j = 0; j < ring.size(); j++) {
                var degrees = ring[j] % 1000;
                var thick = ringWidth(w) * (3 + 7 * (ring[j] / 1000) / 6.0) / 10;
                dc.setPenWidth(thick.toNumber());
                // Garmin counts from 3 o'clock, counterclockwise; one degree of air between blocks.
                dc.drawArc(w / 2, w / 2, outer - thick / 2, Graphics.ARC_CLOCKWISE, (450 - angle) % 360, (451 - angle - degrees) % 360);
                angle += degrees;
            }
        }
    }
}

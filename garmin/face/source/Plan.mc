import Toybox.Lang;
import Toybox.Time;
import Toybox.Time.Gregorian;

//! What to say at a given moment. No drawing here, so it can be tested (PlanTest.mc). The preview in the app makes the
//! same choices (src/features/watchFace/watchFaceModel.ts): change both.
module Plan {
    const SEPARATOR = " · ";
    const WEEKDAYS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"] as Array<String>;
    const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"] as Array<String>;
    const DAY_SECONDS = 86400;

    //! Days since 1970-01-01 of a calendar date.
    function dayNumber(year as Number, month as Number, day as Number) as Number {
        var moment = Gregorian.moment({ :year => year, :month => month, :day => day, :hour => 0, :minute => 0, :second => 0 });
        return moment.value() / DAY_SECONDS;
    }

    //! Sessions of a day; null when the plan does not reach it.
    function sessionsOn(plan as Dictionary, day as Number) as Array<Dictionary>? {
        var days = plan["days"] as Array<Array<Dictionary> >;
        var index = day - (plan["from"] as Number);
        return index < 0 || index >= days.size() ? null : days[index];
    }

    //! The next session still to do: the first that has not ended, else the last one left. Null when all are done.
    function next(sessions as Array<Dictionary>, minute as Number) as Dictionary? {
        var last = null as Dictionary?;
        for (var i = 0; i < sessions.size(); i++) {
            var session = sessions[i];
            if (session["done"] == true) {
                continue;
            }
            last = session;
            if ((session["end"] as Number) > minute) {
                break;
            }
        }
        return last;
    }

    //! The three lines under the time, as [text, colour] pairs. A colour is a sport, :done, :main or :soft.
    function lines(plan as Dictionary, day as Number, minute as Number) as Array<Array> {
        var sessions = sessionsOn(plan, day);
        if (sessions == null) {
            return [["Sin datos de hoy", :main], ["", :main], ["Abre Garmin Connect", :soft]];
        }
        var session = next(sessions, minute);
        if (session != null) {
            var later = 0;
            for (var i = sessions.indexOf(session) + 1; i < sessions.size(); i++) {
                later += sessions[i]["done"] == true ? 0 : 1;
            }
            var head = session["head"] as String;
            if (later > 0) {
                head += SEPARATOR + "y " + later + " más";
            }
            return [[head, session["sport"]], [session["title"], :main], [session["info"], :soft]];
        }
        var first = sessions.size() == 0 ? ["Descanso", :main] : ["Hecho", :done];
        var tomorrow = sessionsOn(plan, day + 1);
        if (tomorrow == null) {
            return [first, ["", :main], ["", :soft]];
        }
        if (tomorrow.size() == 0) {
            return [first, ["Mañana: descanso", :soft], ["", :soft]];
        }
        return [first, ["Mañana: " + tomorrow[0]["head"], tomorrow[0]["sport"]], [tomorrow[0]["info"], :soft]];
    }

    //! Last line: how long to the race, or how old the data is after a day without news.
    function foot(plan as Dictionary, day as Number, now as Number) as String {
        var at = plan["at"] as Number;
        if (now - at > DAY_SECONDS) {
            var info = Gregorian.info(new Time.Moment(at), Time.FORMAT_SHORT);
            return "Datos del " + WEEKDAYS[(info.day_of_week as Number) - 1] + " " + info.day;
        }
        var race = plan["race"] as Dictionary?;
        var days = race == null ? -1 : (race["day"] as Number) - day;
        if (race == null || days < 0) {
            return "";
        }
        var when = days == 0 ? "Hoy" : (days == 1 ? "Mañana" : days + " días");
        return when + SEPARATOR + (race["name"] as String);
    }

    //! "K7QF3MZ8" -> "K7QF 3MZ8"
    function spaced(code as String) as String {
        return (code.substring(0, 4) as String) + " " + (code.substring(4, code.length()) as String);
    }

    //! The same text one step shorter: without its last part if `byParts`, else cut with dots.
    function shorter(text as String, byParts as Boolean) as String {
        var at = null as Number?;
        var from = 0;
        var found = text.find(SEPARATOR);
        while (found != null) {
            at = from + found;
            from = at + 1;
            found = (text.substring(from, text.length()) as String).find(SEPARATOR);
        }
        if (byParts && at != null) {
            return text.substring(0, at) as String;
        }
        var end = text.length() - (text.find("...") == null ? 1 : 4);
        return end < 1 ? "" : (text.substring(0, end) as String) + "...";
    }
}

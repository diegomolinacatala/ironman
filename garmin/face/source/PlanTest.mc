import Toybox.Lang;
import Toybox.Test;

(:test)
module PlanTest {
    function session(head as String, end as Number, done as Boolean) as Dictionary {
        return { "sport" => "run", "head" => head, "title" => "Rodaje", "info" => "1h · Z2", "done" => done, "end" => end, "ring" => [2360] };
    }

    //! Day 20000 has two sessions, 20001 is rest, 20002 one session.
    function plan(firstDone as Boolean, secondDone as Boolean) as Dictionary {
        return {
            "from" => 20000,
            "days" => [[session("Natación · 07:00", 480, firstDone), session("Carrera · 19:00", 1200, secondDone)], [], [session("Bici", 1440, false)]],
            "race" => { "name" => "Valencia", "day" => 20116 },
            "at" => 1000000
        };
    }

    (:test)
    function days(logger as Test.Logger) as Boolean {
        Test.assertEqual(Plan.dayNumber(1970, 1, 1), 0);
        // Same number as dayNumber('2026-12-24') in src/domain/__tests__/watchFace.test.ts.
        Test.assertEqual(Plan.dayNumber(2026, 12, 24), 20811);
        return true;
    }

    (:test)
    function pending(logger as Test.Logger) as Boolean {
        Test.assertEqual(Plan.lines(plan(false, false), 20000, 420)[0][0], "Natación · 07:00 · y 1 más");
        // The swim is over but not marked: the run is what is left.
        Test.assertEqual(Plan.lines(plan(false, false), 20000, 700)[0][0], "Carrera · 19:00");
        Test.assertEqual(Plan.lines(plan(true, false), 20000, 420)[0][0], "Carrera · 19:00");
        Test.assertEqual(Plan.lines(plan(true, false), 20000, 1300)[0][0], "Carrera · 19:00");
        return true;
    }

    (:test)
    function doneRestAndNoData(logger as Test.Logger) as Boolean {
        var done = Plan.lines(plan(true, true), 20000, 700);
        Test.assertEqual(done[0][0], "Hecho");
        Test.assertEqual(done[1][0], "Mañana: descanso");
        var rest = Plan.lines(plan(true, true), 20001, 700);
        Test.assertEqual(rest[0][0], "Descanso");
        Test.assertEqual(rest[1][0], "Mañana: Bici");
        Test.assertEqual(Plan.lines(plan(true, true), 20003, 700)[0][0], "Sin datos de hoy");
        return true;
    }

    (:test)
    function foot(logger as Test.Logger) as Boolean {
        Test.assertEqual(Plan.foot(plan(true, true), 20000, 1000000), "116 días · Valencia");
        Test.assertEqual(Plan.foot(plan(true, true), 20115, 1000000), "Mañana · Valencia");
        Test.assertEqual(Plan.foot(plan(true, true), 20116, 1000000), "Hoy · Valencia");
        Test.assertEqual(Plan.foot(plan(true, true), 20117, 1000000), "");
        Test.assertEqual(Plan.foot(plan(true, true), 20000, 1090000).find("Datos del "), 0);
        return true;
    }

    (:test)
    function texts(logger as Test.Logger) as Boolean {
        Test.assertEqual(Plan.spaced("K7QF3MZ8"), "K7QF 3MZ8");
        Test.assertEqual(Plan.shorter("1h · Z2 · 145-151 ppm", true), "1h · Z2");
        Test.assertEqual(Plan.shorter("Rodaje", true), "Rodaj...");
        Test.assertEqual(Plan.shorter("Rodaj...", true), "Roda...");
        Test.assertEqual(Plan.shorter("R...", true), "");
        Test.assertEqual(Plan.shorter("116 días · Valencia", false), "116 días · Valenci...");
        return true;
    }
}

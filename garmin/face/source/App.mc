import Toybox.Application;
import Toybox.Application.Storage;
import Toybox.Background;
import Toybox.Communications;
import Toybox.Cryptography;
import Toybox.Lang;
import Toybox.System;
import Toybox.Time;
import Toybox.WatchUi;

//! RoadTo watch face (docs/ARCHITECTURE.md §40). The background service asks the server for the plan; the face only
//! draws what is stored, so it works without a phone.
//!
//! Storage: "secret" (made here, never shown), "code" (while not linked), "plan" (while linked).
(:background)
class RoadToApp extends Application.AppBase {
    private var _view as FaceView?;

    function initialize() {
        AppBase.initialize();
    }

    // The view only exists in the foreground, where this is called.
    (:typecheck(disableBackgroundCheck))
    function getInitialView() as [Views] or [Views, InputDelegates] {
        if (Storage.getValue("secret") == null) {
            var bytes = Cryptography.randomBytes(32);
            var secret = "rb_";
            for (var i = 0; i < bytes.size(); i++) {
                secret += bytes[i].format("%02x");
            }
            Storage.setValue("secret", secret);
        }
        wake();
        var view = new FaceView();
        _view = view;
        return [view];
    }

    function getServiceDelegate() as [System.ServiceDelegate] {
        return [new PlanService()];
    }

    //! Makes sure a request is scheduled: at once the first time.
    function wake() as Void {
        if (Background.getTemporalEventRegisteredTime() != null) {
            return;
        }
        if (Background.getLastTemporalEventTime() == null) {
            Background.registerForTemporalEvent(Time.now());
        } else {
            askEvery(5);
        }
    }

    private function askEvery(minutes as Number) as Void {
        // Garmin allows 5 minutes at least; a day at most in case the server sends nonsense.
        var safe = minutes < 5 ? 5 : (minutes > 1440 ? 1440 : minutes);
        Background.registerForTemporalEvent(new Time.Duration(safe * 60));
    }

    //! A plan, a code or the number of an error. An error changes nothing: the face keeps what it had.
    (:typecheck(disableBackgroundCheck))
    function onBackgroundData(data as Application.PersistableType) as Void {
        var every = Storage.getValue("plan") == null ? 5 : 30;
        if (data instanceof Dictionary) {
            if (data["days"] != null) {
                Storage.setValue("plan", data as Dictionary<Storage.KeyType, Storage.ValueType>);
                Storage.deleteValue("code");
            } else if (data["code"] != null) {
                Storage.setValue("code", data["code"] as String);
                Storage.deleteValue("plan");
            }
            if (data["every"] instanceof Number) {
                every = data["every"] as Number;
            }
        }
        askEvery(every);
        var view = _view;
        if (view != null) {
            view.reload();
            WatchUi.requestUpdate();
        }
    }
}

(:background)
class PlanService extends System.ServiceDelegate {
    function initialize() {
        ServiceDelegate.initialize();
    }

    function onTemporalEvent() as Void {
        var secret = Storage.getValue("secret");
        if (secret == null) {
            Background.exit(null);
            return;
        }
        Communications.makeWebRequest(
            SERVER_URL,
            null,
            {
                :method => Communications.HTTP_REQUEST_METHOD_GET,
                // The secret travels in the header: addresses end up in logs.
                :headers => { "Authorization" => "Bearer " + secret },
                :responseType => Communications.HTTP_RESPONSE_CONTENT_TYPE_JSON
            },
            method(:onPlan)
        );
    }

    function onPlan(code as Number, data as Communications.ContentType or Null) as Void {
        if (code != 200 || !(data instanceof Dictionary)) {
            Background.exit(code);
            return;
        }
        var plan = data as Dictionary;
        plan.put("at", Time.now().value());
        try {
            Background.exit(plan as Dictionary<Application.PropertyKeyType, Application.PropertyValueType>);
        } catch (e instanceof Background.ExitDataSizeLimitException) {
            Background.exit(-1);
        }
    }
}

from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

from events_pipeline.sources.simpleview_pages import SimpleviewPagesFetcher, occurrence_days

CT = ZoneInfo("America/Chicago")
LO, HI = date(2026, 12, 7), date(2027, 2, 10)

PAGE = """<html><head>
<meta property="og:title" content="17th Annual UU Handcrafted Bazaar | Rochester, MN 55906" />
<meta property="og:image" content="https://assets.simpleviewinc.com/x.jpg" />
</head><body>
<script>var data = {"startDate":"2026-12-12T05:00:00.000Z","endDate":"2026-12-13T04:59:59.000Z","recurType":0,
"startTime":"10:00:00","endTime":"15:00:00","location":"Our Saviors Lutheran Church","address1":"2124 Viola Road NE ",
"city":"Rochester","admission":"free","latitude":44.0449001,"longitude":-92.43295069999999};</script>
<div><span>Dates:</span><span>December 12, 2026</span></div>
<div><span>Location:</span><span>Our Saviors Lutheran Church</span></div>
<div><span>Address:</span><span>2124 Viola Road NE , Fellowship Hall, Rochester, MN 55906</span></div>
<div><span>Time:</span><span>10:00 AM to 3:00 PM</span></div>
<div><span>Price:</span><span>free</span></div>
</body></html>"""

WEEKLY = PAGE.replace("17th Annual UU Handcrafted Bazaar", "Lapsit Storytime").replace(
    '"startDate":"2026-12-12T05:00:00.000Z","endDate":"2026-12-13T04:59:59.000Z"',
    '"startDate":"2026-09-02T05:00:00.000Z","endDate":"2026-12-17T05:59:59.000Z"').replace(
    "<span>December 12, 2026</span></div>",
    "<span>September 2, 2026 - December 16, 2026</span></div><div><span>Recurrence:</span><span>Recurring weekly on Wednesday</span></div>")


class Fixed(SimpleviewPagesFetcher):
    def window(self):
        s = datetime(2026, 12, 7, tzinfo=CT)
        return s, s + timedelta(days=65)


def fetcher():
    return Fixed({"timezone": "America/Chicago", "window_days": 65},
                 {"base_url": "https://www.experiencerochestermn.com"}, "experience_rochester")


def test_one_day_event_page():
    [ev] = fetcher().parse_page(PAGE, "https://www.experiencerochestermn.com/event/17th-annual-uu-handcrafted-bazaar/69403/")
    assert ev.title == "17th Annual UU Handcrafted Bazaar"
    assert ev.start_at == datetime(2026, 12, 12, 10, 0, tzinfo=CT)
    assert ev.end_at == datetime(2026, 12, 12, 15, 0, tzinfo=CT)
    assert ev.venue_name == "Our Saviors Lutheran Church"
    assert ev.address.startswith("2124 Viola Road NE, Fellowship Hall")
    assert ev.is_free is True and round(ev.lat, 3) == 44.045
    assert ev.source_event_id == "69403-20261212"


def test_weekly_page_expands_inside_window():
    evs = fetcher().parse_page(WEEKLY, "https://www.experiencerochestermn.com/event/lapsit-storytime/69029/")
    assert [e.start_at.date() for e in evs] == [date(2026, 12, 9), date(2026, 12, 16)]
    assert all(e.start_at.hour == 10 for e in evs)


def test_occurrence_rules():
    assert occurrence_days("12/4/2026, 12/8/2026, 12/9/2026", None, None, None, None, LO, HI) == [date(2026, 12, 8), date(2026, 12, 9)]
    assert occurrence_days(None, "Recurring daily", date(2026, 12, 6), date(2026, 12, 9), None, LO, HI) == [
        date(2026, 12, 7), date(2026, 12, 8), date(2026, 12, 9)]
    assert occurrence_days(None, "Recurring weekly on Monday, Friday", date(2026, 12, 1), date(2026, 12, 14), None, LO, HI) == [
        date(2026, 12, 7), date(2026, 12, 11), date(2026, 12, 14)]
    # a range already under way shows from today
    assert occurrence_days("November 20, 2026 - January 3, 2027", None, date(2026, 11, 20), date(2027, 1, 3), None, LO, HI) == [LO]
    # an unknown pattern falls back to the next date
    assert occurrence_days(None, "Recurring monthly on the second Tuesday", date(2026, 1, 1), date(2027, 6, 1),
                           date(2026, 12, 8), LO, HI) == [date(2026, 12, 8)]


def test_long_daily_exhibit_is_one_listing():
    page = PAGE.replace("17th Annual UU Handcrafted Bazaar", "Forms of Care").replace(
        '"startDate":"2026-12-12T05:00:00.000Z","endDate":"2026-12-13T04:59:59.000Z"',
        '"startDate":"2026-10-01T05:00:00.000Z","endDate":"2027-01-31T05:59:59.000Z"').replace(
        "<span>December 12, 2026</span></div>",
        "<span>October 1, 2026 - January 30, 2027</span></div><div><span>Recurrence:</span><span>Recurring daily</span></div>")
    [ev] = fetcher().parse_page(page, "https://www.experiencerochestermn.com/event/forms-of-care/1/")
    assert ev.start_at.date() == date(2026, 12, 7) and ev.end_at.date() == date(2027, 1, 30)

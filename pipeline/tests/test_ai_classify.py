"""Sanity check for the free AI category guess. Skipped unless the [ai] extra is installed."""
import pytest

pytest.importorskip("fastembed")

from events_pipeline.ai_classify import Classifier, event_text  # noqa: E402

CASES = [
    ("Holiday Wreath Making Workshop", "Sawdust & Stitches", "learning"),
    ("Bears Watch Party", "Sluggers World Class Sports Bar", "nightlife"),
    ("Winter Lights Festival", "Lincoln Park", "outdoors"),
    ("Saturday Morning Farmers Market", "Logan Square", "community"),
    ("Whiskey Tasting Flight Night", "Lost Lake", "food"),
    ("The Nutcracker", "Auditorium Theatre", "theater"),
    ("Toddler Dance Party", "Chicago Public Library - Sulzer", "family"),
    ("Jazz Quartet Live", "Pete's Place", "music"),
]
NOISE = ["Doors 7pm", "Special Event", "Private Booking", "TBA"]


@pytest.fixture(scope="module")
def clf():
    return Classifier()


def test_clear_titles_land_in_the_right_group(clf):
    guesses = clf.guess([event_text(t, v, "") for t, v, _ in CASES])
    right = 0
    for (title, _, want), (got, score, lead) in zip(CASES, guesses):
        print(f"{title:40s} want={want:10s} got={got!s:10s} score={score:.2f} lead={lead:.2f}")
        right += got == want
    wrong = [(c[0], g[0]) for c, g in zip(CASES, guesses) if g[0] not in (None, c[2])]
    assert not wrong, f"confident but wrong: {wrong}"
    assert right >= 5, "too cautious: raise examples or lower AI_MIN_SCORE"


def test_vague_titles_stay_other(clf):
    for title, (got, score, lead) in zip(NOISE, clf.guess(NOISE)):
        print(f"{title:40s} got={got!s:10s} score={score:.2f} lead={lead:.2f}")
    assert sum(g is not None for g, _, _ in clf.guess(NOISE)) <= 1

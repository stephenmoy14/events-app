"""Registry of fetchers.

A source in config/cities/<city>.yaml picks its fetcher with `fetcher:` (defaults to the
source's own name). Generic fetchers like tribe_events, bibliocommons and librarymarket can back many sources.
"""
from .base import Fetcher
from .bibliocommons import BiblioCommonsFetcher
from .eventbrite import EventbriteFetcher
from .librarymarket import LibraryMarketFetcher
from .artic import ArticFetcher
from .nyc_permits import NycPermitsFetcher
from .simpleview_pages import SimpleviewPagesFetcher
from .localist import LocalistFetcher
from .nyc_parks import NycParksFetcher
from .park_district import ParkDistrictFetcher
from .ticketmaster import TicketmasterFetcher
from .tribe_events import TribeEventsFetcher

REGISTRY: dict[str, type[Fetcher]] = {
    f.name: f
    for f in (TicketmasterFetcher, EventbriteFetcher, BiblioCommonsFetcher, TribeEventsFetcher,
              ParkDistrictFetcher, LocalistFetcher, NycParksFetcher, LibraryMarketFetcher,
              ArticFetcher, NycPermitsFetcher, SimpleviewPagesFetcher)
}

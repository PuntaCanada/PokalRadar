# Current season refresh

Current-season JSON is a modified OpenLigaDB database, licensed under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Source: [OpenLigaDB](https://www.openligadb.de/). It is downloadable without technical restrictions from the season page. No external logos are imported. Other historical source licenses remain unchanged.

The refresh uses semantic resultTypeKind, with explicit descriptive names as fallback; unknown result slots cannot establish a score. A rejected or unavailable source retains existing data and records the failed attempt. July 1 in Europe/Berlin selects the next season; empty or invalid feeds are not published as new seasons. A daily GitHub Actions run publishes regenerated pages only after local validation. Verify API terms, runner allowance and deployment behavior before enabling production.

API fair use: central daily polling of group revision timestamps, full season download only when revisions change or reconciliation was rejected; identifiable User-Agent links to the project issue contact. Failed requests are not retried immediately; the next scheduled attempt is the following day. See https://www.openligadb.de/nutzungsbedingungen.

## ADDED Requirements

### Requirement: Islands docs show the change, the trade-off and the limits

The hydration topic SHALL show how an app goes from whole-page hydration to islands: a before/after code sample and the build report's before/after lines, taken from the docs app's own change. It SHALL show when islands pay off, using the docs app's measured boot JS and main-thread time and the reason it kept `app`. It SHALL list the limitations of islands in one section: build-time discovery, document navigation, plain-JSON props and lifting, source keys only for exported top-level components, production-only selection, the core runtime every island page loads, and state trimmed to what islands read.

#### Scenario: Reader finds the walkthrough

- **WHEN** a reader opens the hydration topic's islands section
- **THEN** it shows a component before and after its signals move, with the report line for each

#### Scenario: Reader learns when islands are worth it

- **WHEN** a reader wonders whether to switch their app to islands
- **THEN** the topic gives the docs app's measured numbers and what decided its choice

#### Scenario: Reader finds the limits

- **WHEN** a reader looks for what islands can't do
- **THEN** one Limitations section lists each limit with what to do about it

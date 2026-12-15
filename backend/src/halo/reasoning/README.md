# 💡 Reasoning

The **teaching planner**. It takes the question, the observation from `vision` and the session context, and decides how to teach:

- what to say (streamed as `answer.delta`, spoken by `voice`)
- what to point at (`callout` events, numbered in the order they're mentioned)
- what to write down (`note` events for `notebook`)

Prompts live here, in plain text files, so they're easy to review and tune.

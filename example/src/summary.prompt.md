---
name: Summary
version: 1
variables:
  topic: string
output:
  $description: Structured meeting summary
  headline:
    $type: string
    $description: One-sentence summary of the discussion
  sentiment:
    $enum: [positive, neutral, negative]
    $description: Overall tone of the meeting
  actionCount:
    $type: integer
    $description: Number of follow-up actions identified
  decisions:
    $type: [string]
    $description: Key decisions made during the discussion
  nextMeeting?: string
---
# {{topic}}

Summarize key decisions.

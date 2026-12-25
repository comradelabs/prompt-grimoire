---
name: Classify Ticket
version: 1
variables:
  text:
    $type: string
    $description: Raw ticket body
  maxTags?:
    $type: integer
    $description: Maximum number of tags
  channel:
    $enum: [email, chat, phone]
  customerNote:
    $type: string
    $nullable: true
output:
  $description: Ticket classification result
  sentiment:
    $enum: [positive, neutral, negative]
    $description: Detected customer sentiment
  priority:
    $type: integer
    $description: Priority from 1 to 5
  tags:
    $type: [string]
    $description: Assigned topic tags
  assignee:
    $type: string
    $nullable: true
    $description: Assigned agent or null if unassigned
  escalation?:
    $description: Optional escalation details
    reason: string
    level:
      $enum: [1, 2, 3]
  escalated?: boolean
---

Classify the following {{channel}} ticket:
{{text}}
{{#if customerNote}}Customer note: {{customerNote}}{{/if}}
{{#if maxTags}}Return at most {{maxTags}} tags.{{/if}}

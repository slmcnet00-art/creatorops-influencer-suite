// Learning-material text lives in the server's policy settings. The copy kept in the workspace
// (and written on every automatic save) carries only what the screen needs to list the files.

export function stripAttachmentText(attachment = {}) {
  if (!('text' in attachment)) return attachment
  const { text, ...metadata } = attachment
  return { ...metadata, textOmitted: true, textLength: String(text ?? '').length }
}

export function policiesForWorkspace(policies = []) {
  return policies.map((policy) => Array.isArray(policy?.attachments)
    ? { ...policy, attachments: policy.attachments.map(stripAttachmentText) }
    : policy)
}

export function adminConfigForWorkspace(config = {}) {
  return { ...config, policies: policiesForWorkspace(Array.isArray(config.policies) ? config.policies : []) }
}

// A policy restored from the workspace copy has file names but not their text. Saving it would
// replace the server's material with empty files, so it must be reloaded from the server first.
export function policyMissingAttachmentText(policy = {}) {
  return (policy.attachments || []).some((attachment) => attachment?.textOmitted && !attachment.text)
}

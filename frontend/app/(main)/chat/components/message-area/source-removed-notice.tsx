'use client';

import React from 'react';
import { Button, Flex, Text } from '@radix-ui/themes';
import { useTranslation } from 'react-i18next';
import { MaterialIcon } from '@/app/components/ui/MaterialIcon';

export type SourceRemovedScope = 'part' | 'whole';

/** The saved answer's `sourceRemoved` flag: what a deleted record's redaction removed from it, or null. */
export function sourceRemovedOf(value: unknown): SourceRemovedScope | null {
  const scope = (value as { scope?: unknown } | null | undefined)?.scope;
  return scope === 'part' || scope === 'whole' ? scope : null;
}

/**
 * Above an answer a deleted record's text left: what went, in one quiet line in the reader's language (the server
 * stores no words). An answer that went whole offers to ask again from what is still there, where the chat allows it.
 */
export function SourceRemovedNotice({
  scope,
  onAskAgain,
  askAgainDisabled = false,
}: {
  scope: SourceRemovedScope;
  onAskAgain?: () => void;
  askAgainDisabled?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <Flex
      role="note"
      data-testid="source-removed-notice"
      data-scope={scope}
      align="center"
      gap="3"
      wrap="wrap"
      style={{ marginBottom: 'var(--space-3)', maxWidth: '100%' }}
    >
      <Flex align="start" gap="1">
        <MaterialIcon name="info" size={14} color="var(--slate-11)" style={{ marginTop: 2, flexShrink: 0 }} />
        <Text size="2" style={{ color: 'var(--slate-11)' }}>
          {t(scope === 'whole' ? 'chat.sourceRemoved.whole' : 'chat.sourceRemoved.part')}
        </Text>
      </Flex>
      {scope === 'whole' && onAskAgain && (
        <Button size="1" variant="soft" className="touch-size" disabled={askAgainDisabled} onClick={onAskAgain}>
          {t('chat.answerHidden.askAgain')}
        </Button>
      )}
    </Flex>
  );
}

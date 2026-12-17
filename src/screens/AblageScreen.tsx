import React from 'react';
import { router } from 'expo-router';
import { InsetList, ListRow, ScreenContainer, Section } from '../components';
import { TAXONOMY_KINDS } from '../lib/taxonomyKinds';
import { useAppState } from '../state/AppStateContext';
import { useTaxonomy } from '../state/TaxonomyContext';

/** Tab „Ablage“: Stammdaten, Papierkorb, Aufgaben, Versionen, Einstellungen. */
export function AblageScreen() {
  const taxonomy = useTaxonomy();
  const { versionInboxUnread, jobs } = useAppState();
  const runningJobs = jobs.filter((job) => job.status === 'running').length;

  return (
    <ScreenContainer header={{ title: 'Ablage' }} onRefresh={() => taxonomy.refresh()} refreshing={taxonomy.loading && taxonomy.loaded}>
      <Section title="Stammdaten">
        <InsetList>
          {TAXONOMY_KINDS.map((info) => (
            <ListRow
              key={info.kind}
              title={info.label}
              icon={info.icon}
              value={taxonomy.loaded ? String(taxonomy[info.kind].length) : undefined}
              chevron
              onPress={() => router.push({ pathname: '/stammdaten/[kind]', params: { kind: info.kind } })}
            />
          ))}
          <ListRow
            title="Gespeicherte Ansichten"
            icon="savedView"
            value={taxonomy.loaded ? String(taxonomy.saved_views.length) : undefined}
            chevron
            isLast
            onPress={() => router.push({ pathname: '/stammdaten/[kind]', params: { kind: 'saved_views' } })}
          />
        </InsetList>
      </Section>

      <Section title="Dokumente">
        <InsetList>
          <ListRow
            title="Neue Versionen"
            icon="versionInbox"
            value={versionInboxUnread > 0 ? String(versionInboxUnread) : undefined}
            valueColor={versionInboxUnread > 0 ? 'accent' : 'textSecondary'}
            chevron
            onPress={() => router.push('/version-inbox')}
          />
          <ListRow
            title="Aufgaben"
            icon="tasks"
            value={runningJobs > 0 ? `${runningJobs} aktiv` : undefined}
            chevron
            onPress={() => router.push('/aufgaben')}
          />
          <ListRow title="Papierkorb" icon="trash" chevron isLast onPress={() => router.push('/papierkorb')} />
        </InsetList>
      </Section>

      <Section title="Studium & App">
        <InsetList>
          <ListRow
            title="Veranstaltungen & Kalender"
            icon="studium"
            chevron
            onPress={() => router.push('/studium-settings')}
          />
          <ListRow title="Einstellungen" icon="settings" chevron isLast onPress={() => router.push('/einstellungen')} />
        </InsetList>
      </Section>
    </ScreenContainer>
  );
}

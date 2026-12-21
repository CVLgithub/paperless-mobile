import React from 'react';
import { router } from 'expo-router';
import { EmptyState } from './EmptyState';
import { GlassCircleButton } from './GlassSurface';
import { InsetList } from './InsetList';
import { ListRow } from './ListRow';
import { ScreenContainer } from './ScreenContainer';
import { Section } from './Section';
import { SheetContainer } from './SheetContainer';
import { SheetHeader } from './SheetHeader';
import { ToastProvider } from './Toast';

export interface PlaceholderLink {
  title: string;
  subtitle?: string;
  icon: string;
  href: string;
}

export interface PlaceholderScreenProps {
  title: string;
  subtitle?: string;
  icon: string;
  /** what will live here (shown as the message) */
  message: string;
  /** tab screen (large title), pushed page (large title + back) or sheet */
  variant?: 'tab' | 'page' | 'sheet';
  links?: PlaceholderLink[];
}

/**
 * Typed stand-in for screens that are not built yet. Keeps every route
 * compiling and navigable; replace the screen module, not the route file.
 */
export function PlaceholderScreen({ title, subtitle, icon, message, variant = 'tab', links }: PlaceholderScreenProps) {
  const body = (
    <>
      <EmptyState icon={icon} title={title} message={message} />
      {links?.length ? (
        <Section title="Navigation">
          <InsetList>
            {links.map((link, index) => (
              <ListRow
                key={link.href}
                title={link.title}
                subtitle={link.subtitle}
                icon={link.icon}
                chevron
                isLast={index === links.length - 1}
                onPress={() => router.push(link.href as never)}
              />
            ))}
          </InsetList>
        </Section>
      ) : null}
    </>
  );

  if (variant === 'sheet') {
    return (
      <ToastProvider inSheet>
      <SheetContainer
        header={
          <SheetHeader
            title={title}
            subtitle={subtitle}
            leading={
              router.canGoBack() ? (
                <GlassCircleButton icon="chevronLeft" onPress={() => router.back()} accessibilityLabel="Zurück" />
              ) : undefined
            }
          />
        }
      >
        {body}
      </SheetContainer>
      </ToastProvider>
    );
  }
  const leading =
    variant === 'page' ? (
      <GlassCircleButton icon="chevronLeft" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} accessibilityLabel="Zurück" />
    ) : undefined;
  return <ScreenContainer header={{ title, subtitle, leading }}>{body}</ScreenContainer>;
}

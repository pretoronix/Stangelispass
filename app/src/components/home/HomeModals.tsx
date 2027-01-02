import React, { useEffect, useState } from "react";
import { Modal, Platform } from "react-native";
import { MVPModal } from "@/components/features/MVPModal";
import { QRScanner } from "@/components/features/QRScanner";
import { StartRoundPrompt } from "@/components/home/StartRoundPrompt";
import type { RoundPassPurchaseOptions } from "@/components/features/RoundPassSection";
import { InviteModal } from "@/components/features/InviteModal";
import { BroadcastModal } from "@/components/notifications/BroadcastModal";
import { PollsModal } from "@/components/features/polls/PollsModal";
import { MomentsModal } from "@/components/features/moments/MomentsModal";
import { RoundBillModal } from "@/components/features/RoundBillModal";
import {
  getDrinkMode,
  getEventAccent,
  type DrinkMode,
  type EventTemplateId,
} from "@/utils/eventPresets";
import { getRoundPassStatus, type RoundPassStatus } from "@/utils/startRound";
import type { RoundBillParticipant } from "@/utils/roundBill";

/** Longer than the slide out; only for the case that iOS never reports its end. */
const SCANNER_GONE_FALLBACK_MS = 1500;

/**
 * iOS refuses to present a modal while another one is still being dismissed, and
 * React Native does not try again. True from opening the scanner until it left
 * the screen; `onDismiss` exists on iOS only, Android needs no waiting.
 */
const useScannerOnScreen = (scanning: boolean) => {
  const [onScreen, setOnScreen] = useState(scanning);
  if (scanning && !onScreen) setOnScreen(true);

  const isLeaving = onScreen && !scanning && Platform.OS === "ios";
  useEffect(() => {
    if (!isLeaving) return;
    const timer = setTimeout(
      () => setOnScreen(false),
      SCANNER_GONE_FALLBACK_MS,
    );
    return () => clearTimeout(timer);
  }, [isLeaving]);

  return {
    scannerOnScreen: scanning || isLeaving,
    onScannerDismissed: () => setOnScreen(false),
  };
};

interface HomeModalsProps {
  showRecap: boolean;
  setShowRecap: (val: boolean) => void;
  scanning: boolean;
  setScanning: (val: boolean) => void;
  handleScan: (data: string) => void;
  eventActions: any;
  activeEvent: any;
  currentUser: any;
  startRoundPurchase?: RoundPassPurchaseOptions;
  showInvite: boolean;
  setShowInvite: (val: boolean) => void;
  showBroadcast: boolean;
  setShowBroadcast: (val: boolean) => void;
  showPolls?: boolean;
  setShowPolls?: (val: boolean) => void;
  showMoments?: boolean;
  setShowMoments?: (val: boolean) => void;
  showRoundBill?: boolean;
  setShowRoundBill?: (val: boolean) => void;
  billCounts?: RoundBillParticipant[];
  canManageEvent?: boolean;
  recapEventName?: string;
  recapEventTemplate?: EventTemplateId | null;
  recapDrinkMode?: DrinkMode | null;
  recapAccentColor?: string;
  accentColor?: string;
  vipName?: string | null;
  vipTitle?: string | null;
  vipFeaturedQuote?: string | null;
}

export function HomeModals({
  showRecap,
  setShowRecap,
  scanning,
  setScanning,
  handleScan,
  eventActions,
  activeEvent,
  currentUser,
  startRoundPurchase,
  showInvite,
  setShowInvite,
  showBroadcast,
  setShowBroadcast,
  showPolls = false,
  setShowPolls,
  showMoments = false,
  setShowMoments,
  showRoundBill = false,
  setShowRoundBill,
  billCounts = [],
  canManageEvent = false,
  recapEventName,
  recapEventTemplate,
  recapDrinkMode,
  recapAccentColor,
  accentColor,
  vipName,
  vipTitle,
  vipFeaturedQuote,
}: HomeModalsProps) {
  const { scannerOnScreen, onScannerDismissed } = useScannerOnScreen(scanning);
  const resolvedAccentColor =
    accentColor ??
    getEventAccent(activeEvent?.accent_theme, activeEvent?.event_template)
      .primary;
  const resolvedRecapTemplate =
    recapEventTemplate ?? activeEvent?.event_template;
  const resolvedRecapDrinkMode = recapDrinkMode ?? activeEvent?.drink_mode;
  const resolvedRecapAccentColor =
    recapAccentColor ??
    getEventAccent(activeEvent?.accent_theme, resolvedRecapTemplate).primary;
  const startRoundPassStatus: RoundPassStatus =
    eventActions.passRequiredInPrompt
      ? { kind: "needs_pass" }
      : getRoundPassStatus(currentUser);

  return (
    <>
      {/* Round recap (uses Bachelor Party / VIP template when VIP is set) */}
      <MVPModal
        visible={showRecap}
        onClose={() => setShowRecap(false)}
        eventName={recapEventName ?? activeEvent?.name}
        vipName={vipName}
        vipTitle={vipTitle}
        featuredQuote={vipFeaturedQuote}
        eventTemplate={resolvedRecapTemplate}
        drinkMode={resolvedRecapDrinkMode}
        accentColor={resolvedRecapAccentColor}
      />

      {/* QR Scanner Modal */}
      <Modal
        visible={scanning}
        animationType="slide"
        onRequestClose={() => setScanning(false)}
        onDismiss={onScannerDismissed}
      >
        <QRScanner onScan={handleScan} onClose={() => setScanning(false)} />
      </Modal>

      {/* Start Round / Join Event Prompt */}
      <StartRoundPrompt
        visible={eventActions.showStartRoundPrompt && !scannerOnScreen}
        asksForName={eventActions.asksForName}
        pendingAction={eventActions.pendingAction}
        startRoundName={eventActions.startRoundName}
        setStartRoundName={eventActions.setStartRoundName}
        roundName={eventActions.roundName}
        setRoundName={eventActions.setRoundName}
        passType={eventActions.passType}
        setPassType={eventActions.setPassType}
        beerPrice={eventActions.beerPrice}
        setBeerPrice={eventActions.setBeerPrice}
        eventTemplate={eventActions.eventTemplate}
        onSelectEventTemplate={eventActions.selectEventTemplate}
        drinkMode={eventActions.drinkMode}
        onSelectDrinkMode={eventActions.selectDrinkMode}
        accentTheme={eventActions.accentTheme}
        onSelectAccentTheme={eventActions.setAccentTheme}
        passStatus={startRoundPassStatus}
        purchase={startRoundPurchase}
        pendingJoinEventName={eventActions.pendingJoinEventName}
        promptSubmitting={eventActions.promptSubmitting}
        onSubmit={eventActions.submitNamePrompt}
        onCancel={() => {
          eventActions.setStartRoundName("");
          eventActions.setBeerPrice("5.00");
          eventActions.setPassRequiredInPrompt?.(false);
          eventActions.setShowStartRoundPrompt(false);
        }}
      />

      <InviteModal
        visible={showInvite}
        onClose={() => setShowInvite(false)}
        eventId={activeEvent?.id || ""}
        eventName={activeEvent?.name || ""}
      />

      {activeEvent && currentUser && (
        <BroadcastModal
          visible={showBroadcast}
          onClose={() => setShowBroadcast(false)}
          eventId={activeEvent.id}
          senderId={currentUser.id}
          eventName={activeEvent.name}
        />
      )}

      {activeEvent && currentUser && setShowPolls && (
        <PollsModal
          visible={showPolls}
          onClose={() => setShowPolls(false)}
          eventId={activeEvent.id}
          currentUserId={currentUser.id}
          canManageEvent={canManageEvent}
          eventTemplate={activeEvent?.event_template}
          accentColor={resolvedAccentColor}
        />
      )}

      {activeEvent && currentUser && setShowMoments && (
        <MomentsModal
          visible={showMoments}
          onClose={() => setShowMoments(false)}
          eventId={activeEvent.id}
          eventName={activeEvent.name}
          currentUserId={currentUser.id}
          canManageEvent={canManageEvent}
        />
      )}

      {activeEvent && setShowRoundBill && (
        <RoundBillModal
          visible={showRoundBill}
          onClose={() => setShowRoundBill(false)}
          eventId={activeEvent.id}
          eventName={activeEvent.name}
          pricePerBeer={activeEvent.beer_price}
          drinkUnit={getDrinkMode(activeEvent.drink_mode).billUnit}
          counts={billCounts}
          vipUserId={activeEvent.vip_user_id}
          vipName={vipName}
          vipTitle={activeEvent.vip_title}
          accentColor={resolvedAccentColor}
        />
      )}
    </>
  );
}

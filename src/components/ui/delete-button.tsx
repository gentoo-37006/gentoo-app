import * as React from 'react';
import {
  ActivityIndicator,
  Animated,
  Platform,
  Pressable,
  useWindowDimensions,
  View,
  type HostInstance,
} from 'react-native';
import { Trash2 } from 'lucide-react-native';
import { useColorScheme } from 'nativewind';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import {
  buttonTextVariants,
  buttonVariants,
  type ButtonProps,
} from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { ConfirmationMenu } from '@/components/ui/confirmation-menu';
import { Text, TextClassContext } from '@/components/ui/text';
import {
  DeleteTooltipPortal,
  type DeleteTooltipAnchor,
} from '@/components/ui/delete-tooltip-portal';
import { useDragOverlay } from '@/components/drag-overlay';
import {
  useScreenScrollTracker,
  type ScreenScrollTracker,
} from '@/components/ui/screen';
import { cn } from '@/lib/utils';

const TOOLTIP_VIEWPORT_MARGIN = 8;
const TOOLTIP_ANCHOR_GAP = 8;
const HOLD_DURATION_MS = 1000;
const TOUCH_HINT_DURATION_MS = 1500;
const OPEN_CONFIRMATION_ACTION = 'open-confirmation';

function NativeDeleteTooltip({
  anchor,
  text,
  viewportWidth,
  scrollTracker,
  scrollStart,
}: {
  anchor: DeleteTooltipAnchor;
  text: string;
  viewportWidth: number;
  scrollTracker: ScreenScrollTracker;
  scrollStart: number;
}) {
  const topInset = React.useContext(SafeAreaInsetsContext)?.top ?? 0;
  const [size, setSize] = React.useState({ width: 0, height: 0 });
  const [scrollTranslation] = React.useState(() => new Animated.Value(0));
  const isMeasured = size.width > 0 && size.height > 0;
  const left = Math.min(
    Math.max(
      anchor.left + anchor.width / 2 - size.width / 2,
      TOOLTIP_VIEWPORT_MARGIN
    ),
    viewportWidth - size.width - TOOLTIP_VIEWPORT_MARGIN
  );
  const above = anchor.top - size.height - TOOLTIP_ANCHOR_GAP;
  const top = above >= topInset + TOOLTIP_VIEWPORT_MARGIN
    ? above
    : anchor.top + anchor.height + TOOLTIP_ANCHOR_GAP;

  React.useEffect(() => {
    const update = (offset: number) => scrollTranslation.setValue(scrollStart - offset);
    update(scrollTracker.getOffset());
    return scrollTracker.subscribe(update);
  }, [scrollStart, scrollTracker, scrollTranslation]);

  return (
    <Animated.View
      onLayout={(event) => {
        const { width, height } = event.nativeEvent.layout;
        if (width !== size.width || height !== size.height) {
          setSize({ width, height });
        }
      }}
      className="absolute rounded-sm border border-border bg-popover px-2.5 py-1.5"
      style={{
        left,
        top,
        maxWidth: viewportWidth - TOOLTIP_VIEWPORT_MARGIN * 2,
        opacity: isMeasured ? 1 : 0,
        transform: [{ translateY: scrollTranslation }],
        pointerEvents: 'none',
      }}
    >
      <Text
        className="select-none text-xs font-semibold text-popover-foreground"
        numberOfLines={1}
        selectable={false}
      >
        {text}
      </Text>
    </Animated.View>
  );
}

/**
 * Whether the pointer is coarse (touch). `Platform.OS === 'web'` is also true
 * for the web app on a phone or tablet, where a Shift key may not be available.
 */
function useCoarsePointer() {
  const [coarse, setCoarse] = React.useState(false);

  React.useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined' || !window.matchMedia) return;

    const query = window.matchMedia('(pointer: coarse)');
    const update = () => setCoarse(query.matches);
    update();
    query.addEventListener?.('change', update);
    return () => query.removeEventListener?.('change', update);
  }, []);

  return coarse;
}

function useShiftPressed() {
  const [pressed, setPressed] = React.useState(false);

  React.useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;

    const update = (event: KeyboardEvent) => setPressed(event.shiftKey);
    const reset = () => setPressed(false);

    window.addEventListener('keydown', update);
    window.addEventListener('keyup', update);
    window.addEventListener('blur', reset);
    return () => {
      window.removeEventListener('keydown', update);
      window.removeEventListener('keyup', update);
      window.removeEventListener('blur', reset);
    };
  }, []);

  return pressed;
}

type ActionButtonProps = Omit<ButtonProps, 'onPress' | 'onLongPress' | 'delayLongPress'> & {
  onPress?: () => void;
};

type ConfirmationButtonProps = ActionButtonProps & {
  confirmationAction: string;
  onDesktopPress?: () => void;
};

type MeasuredTooltipAnchor = DeleteTooltipAnchor & {
  scrollStart: number;
};

export function ConfirmationButton({
  confirmationAction,
  onDesktopPress,
  className,
  iconClassName,
  icon,
  variant,
  size,
  label,
  loading,
  disabled,
  children,
  onHoverIn,
  onHoverOut,
  onPress,
  ...pressableProps
}: ConfirmationButtonProps) {
  const { width: viewportWidth } = useWindowDimensions();
  const { colorScheme } = useColorScheme();
  const dragOverlay = useDragOverlay();
  const screenScroll = useScreenScrollTracker();
  const shiftPressed = useShiftPressed();
  const coarsePointer = useCoarsePointer();
  const [hovered, setHovered] = React.useState(false);
  const [showTouchHint, setShowTouchHint] = React.useState(false);
  const [menuOpen, setMenuOpen] = React.useState(false);
  const [tooltipAnchor, setTooltipAnchor] = React.useState<MeasuredTooltipAnchor | null>(null);
  const [tooltipSession, setTooltipSession] = React.useState(0);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const menuOpenRef = React.useRef(false);
  const buttonRef = React.useRef<HostInstance>(null);
  const tooltipId = React.useId().replace(/[^a-z0-9_-]/gi, '');
  const tooltipAnchorName = `--delete-tooltip-${tooltipId}`;
  const isDisabled = disabled || loading;
  const isWeb = Platform.OS === 'web';
  const shiftGate = isWeb && !coarsePointer;
  if ((isDisabled || shiftGate) && menuOpen) setMenuOpen(false);
  const showMenu = !isDisabled && !shiftGate && menuOpen;
  const menuLabel = confirmationAction.charAt(0).toUpperCase() + confirmationAction.slice(1);
  const webConfirmationEnabled = shiftGate && shiftPressed;
  const textClass = buttonTextVariants({ variant });
  const showTooltip =
    !isDisabled && (shiftGate ? hovered && !shiftPressed : showTouchHint && !menuOpen);
  const showDangerIcon =
    !isDisabled && (shiftGate ? hovered && shiftPressed : menuOpen);
  const tooltipText = shiftGate
    ? `Hold Shift to ${confirmationAction}`
    : `Hold to ${confirmationAction}`;
  const confirmationTextClass = cn(
    textClass,
    showDangerIcon && variant !== 'destructive' && 'text-destructive'
  );

  const measureTooltipAnchor = React.useCallback(() =>
    buttonRef.current?.measureInWindow((left, top, width, height) => {
      const scrollStart = isWeb ? 0 : screenScroll.getOffset();
      setTooltipAnchor((current) => {
        if (
          current?.left === left &&
          current.top === top &&
          current.width === width &&
          current.height === height &&
          current.scrollStart === scrollStart
        ) {
          return current;
        }
        return { left, top, width, height, scrollStart };
      });
    }), [isWeb, screenScroll]);

  React.useEffect(() => {
    if (!isWeb || !buttonRef.current) return;
    const element = buttonRef.current as unknown as HTMLElement;
    element.style.setProperty('anchor-name', tooltipAnchorName);
    return () => {
      element.style.removeProperty('anchor-name');
    };
  }, [isWeb, tooltipAnchorName]);

  React.useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    []
  );

  React.useEffect(() => {
    if (!showMenu) menuOpenRef.current = false;
  }, [showMenu]);

  React.useEffect(() => {
    if (isWeb || !showTooltip || !tooltipAnchor) return;

    dragOverlay.show(
      <NativeDeleteTooltip
        key={tooltipSession}
        anchor={tooltipAnchor}
        text={tooltipText}
        viewportWidth={viewportWidth}
        scrollTracker={screenScroll}
        scrollStart={tooltipAnchor.scrollStart}
      />
    );
    return () => dragOverlay.hide();
  }, [
    dragOverlay,
    isWeb,
    showTooltip,
    tooltipAnchor,
    tooltipSession,
    tooltipText,
    viewportWidth,
    screenScroll,
  ]);

  React.useEffect(() => {
    if (!showTooltip) return;

    if (isWeb && typeof window !== 'undefined') {
      const trackAnchor = () => measureTooltipAnchor();
      window.addEventListener('scroll', trackAnchor, true);
      window.addEventListener('resize', trackAnchor);
      return () => {
        window.removeEventListener('scroll', trackAnchor, true);
        window.removeEventListener('resize', trackAnchor);
      };
    }

    return;
  }, [isWeb, measureTooltipAnchor, screenScroll, showTooltip]);

  const clearHint = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setShowTouchHint(false);
  };

  const showHint = () => {
    if (isDisabled || menuOpenRef.current) return;
    if (!isWeb) setTooltipSession((current) => current + 1);
    measureTooltipAnchor();
    setShowTouchHint(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(clearHint, TOUCH_HINT_DURATION_MS);
  };

  const openMenu = () => {
    if (isDisabled || menuOpenRef.current) return;
    clearHint();
    if (isWeb) measureTooltipAnchor();
    menuOpenRef.current = true;
    setMenuOpen(true);
  };

  const closeMenu = () => {
    menuOpenRef.current = false;
    setMenuOpen(false);
  };

  const selectAction = () => {
    // Native events may reach JS before the closed menu has re-rendered.
    if (!menuOpenRef.current || isDisabled) return;
    closeMenu();
    onPress?.();
  };

  return (
    <Pressable
      ref={buttonRef}
      {...pressableProps}
      className={cn(
        'relative',
        isWeb && (!shiftGate || webConfirmationEnabled ? 'cursor-pointer' : 'cursor-default'),
        isWeb && !shiftGate && 'select-none',
        className
      )}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityHint={shiftGate ? pressableProps.accessibilityHint : tooltipText}
      accessibilityActions={
        shiftGate || isDisabled ? pressableProps.accessibilityActions : [
          ...(pressableProps.accessibilityActions ?? []),
          { name: OPEN_CONFIRMATION_ACTION, label: `Confirm: ${confirmationAction}` },
        ]
      }
      onAccessibilityAction={(event) => {
        if (!shiftGate && event.nativeEvent.actionName === OPEN_CONFIRMATION_ACTION) {
          openMenu();
        } else {
          pressableProps.onAccessibilityAction?.(event);
        }
      }}
      accessibilityState={{
        ...pressableProps.accessibilityState,
        disabled: isDisabled || (shiftGate && !webConfirmationEnabled),
      }}
      delayLongPress={HOLD_DURATION_MS}
      onLongPress={shiftGate ? undefined : openMenu}
      onPressIn={(event) => {
        if (!shiftGate) clearHint();
        pressableProps.onPressIn?.(event);
      }}
      onPress={shiftGate ? (webConfirmationEnabled ? onDesktopPress ?? onPress : undefined) : showHint}
      onHoverIn={(event) => {
        setHovered(true);
        if (shiftGate) measureTooltipAnchor();
        onHoverIn?.(event);
      }}
      onHoverOut={(event) => {
        setHovered(false);
        onHoverOut?.(event);
      }}
    >
      <DeleteTooltipPortal
        visible={isWeb && showTooltip}
        anchor={tooltipAnchor}
        anchorName={tooltipAnchorName}
        text={tooltipText}
      />
      <TextClassContext.Provider value={confirmationTextClass}>
        <View
          className={cn(
            buttonVariants({ variant, size }),
            isDisabled && 'opacity-50',
            className && 'w-full',
            className
          )}
          style={[
            { pointerEvents: 'none' },
            variant === 'destructive' && !showDangerIcon
              ? { backgroundColor: colorScheme === 'dark' ? '#7F1D1D' : '#A84F4F' }
              : undefined,
            shiftGate && !webConfirmationEnabled && (variant === 'outline' || variant === 'ghost')
              ? { backgroundColor: 'transparent', opacity: isDisabled ? 0.5 : 1 }
              : undefined,
          ]}
        >
          {loading ? (
            <ActivityIndicator size="small" className={confirmationTextClass} />
          ) : (
            icon && (
              <Icon
                as={icon}
                size={18}
                className={cn(confirmationTextClass, iconClassName)}
              />
            )
          )}
          {label ? <Text className={confirmationTextClass}>{label}</Text> : children}
        </View>
      </TextClassContext.Provider>
      {!shiftGate && (
        <ConfirmationMenu
          visible={showMenu}
          anchor={tooltipAnchor}
          label={menuLabel}
          onConfirm={selectAction}
          onClose={closeMenu}
        />
      )}
    </Pressable>
  );
}

export function DeleteButton(props: ActionButtonProps) {
  return (
    <ConfirmationButton
      {...props}
      confirmationAction="delete"
      icon={props.icon ?? Trash2}
    />
  );
}

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Keyboard, Platform, ScrollView, TextInput, View, type KeyboardEvent, type ScrollViewProps } from 'react-native';

export function useKeyboardTop() {
  const [top, setTop] = useState(() => Keyboard.metrics()?.screenY);
  useEffect(() => {
    const show = (event: KeyboardEvent) => setTop(event.endCoordinates.screenY);
    const hide = () => setTop(undefined);
    const listeners = [
      Keyboard.addListener('keyboardDidShow', show),
      Keyboard.addListener('keyboardDidHide', hide),
    ];
    if (Platform.OS === 'ios') {
      listeners.push(Keyboard.addListener('keyboardWillShow', show),
        Keyboard.addListener('keyboardWillHide', hide));
    }
    return () => listeners.forEach(listener => listener.remove());
  }, []);
  return top;
}

const Reveal = createContext<() => void>(() => { });

export function FormInput({ onFocus, ...props }: React.ComponentProps<typeof TextInput>) {
  const reveal = useContext(Reveal);
  return <TextInput {...props} onFocus={event => { onFocus?.(event); reveal(); }} />;
}

// Leave room for the field label above and the next control below, even on short screens.
export function scrollDelta(top: number, height: number, viewport: number) {
  const lower = Math.min(30, Math.max(0, viewport - height));
  const upper = Math.max(lower, viewport - height - 88);
  return top - Math.min(upper, Math.max(lower, top));
}

type Props = ScrollViewProps & { header?: ReactNode; resetKey?: string };

export function FormScroll({ children, header, resetKey, ...props }: Props) {
  const keyboardTop = useKeyboardTop();
  const frame = useRef<React.ComponentRef<typeof View>>(null);
  const viewport = useRef<React.ComponentRef<typeof View>>(null);
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const focused = useRef<ReturnType<typeof TextInput.State.currentlyFocusedInput>>(undefined);
  const offset = useRef(0);
  const pending = useRef<number | undefined>(undefined);
  const [overlap, setOverlap] = useState(0);

  // Android often resizes the window itself. Only reserve the remaining covered area.
  const resize = useCallback(() => {
    if (keyboardTop === undefined) { setOverlap(0); return; }
    frame.current?.measureInWindow((_, y, _width, height) => {
      setOverlap(Math.max(0, Math.min(height, y + height - keyboardTop)));
    });
  }, [keyboardTop]);
  useLayoutEffect(resize, [resize]);

  const reveal = useCallback(() => {
    if (pending.current !== undefined) cancelAnimationFrame(pending.current);
    pending.current = requestAnimationFrame(() => {
      const input = TextInput.State.currentlyFocusedInput();
      if (!input || input !== focused.current) return;
      viewport.current?.measureInWindow((_, y, _width, height) => {
        input.measureInWindow((_x, fieldY, _w, fieldHeight) => {
          if (!height || !fieldHeight || input !== TextInput.State.currentlyFocusedInput()) return;
          const delta = scrollDelta(fieldY - y, fieldHeight, height);
          if (Math.abs(delta) > 1) scroll.current?.scrollTo({ y: Math.max(0, offset.current + delta), animated: false });
        });
      });
    });
  }, []);
  const onFieldFocus = useCallback(() => {
    focused.current = TextInput.State.currentlyFocusedInput();
    reveal();
  }, [reveal]);
  useLayoutEffect(() => {
    if (keyboardTop !== undefined) reveal();
  }, [keyboardTop, reveal]);
  useEffect(() => () => {
    if (pending.current !== undefined) cancelAnimationFrame(pending.current);
  }, []);
  useLayoutEffect(() => {
    scroll.current?.scrollTo({ y: 0, animated: false });
  }, [resetKey]);

  return <View ref={frame} collapsable={false} onLayout={resize} style={{ flex: 1 }}>
    <View style={{ flex: 1, marginBottom: keyboardTop === undefined ? 0 : overlap }}>
      {header}
      <View ref={viewport} collapsable={false} style={{ flex: 1 }} onLayout={reveal}>
        <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" keyboardDismissMode="none"
          scrollEventThrottle={16} onScroll={event => { offset.current = event.nativeEvent.contentOffset.y; }}
          {...props}>
          <Reveal.Provider value={onFieldFocus}>{children}</Reveal.Provider>
        </ScrollView>
      </View>
    </View>
  </View>;
}

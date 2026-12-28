/** React reads this flag to know that state updates in tests are wrapped in act(). */
// eslint-disable-next-line no-var -- only var declares a property of globalThis
declare var IS_REACT_ACT_ENVIRONMENT: boolean;

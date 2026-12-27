// Design tokens used until the Design session writes its own style.json.
export type TextStyle = { size: number; line: number; weight: 'Regular' | 'Medium' | 'Semi Bold' | 'Bold'; track?: number; font?: string }; // track: letter spacing in percent; font: another family than the main one
export type Style = { name: string; font: string; colors: Record<string, string>; text: Record<string, TextStyle>; corners?: { control: number; panel: number } };

export const defaultStyle: Style = {
  name: 'Default',
  font: 'Inter',
  colors: {
    background: '#F6F7F9', surface: '#FFFFFF', subtle: '#EEF0F3', text: '#14171F', muted: '#5B6272',
    border: '#D9DDE4', primary: '#1F5EFF', onPrimary: '#FFFFFF', success: '#177245', danger: '#C22B2B',
  },
  text: {
    display: { size: 48, line: 56, weight: 'Bold' },
    title: { size: 28, line: 36, weight: 'Bold' },
    heading: { size: 20, line: 28, weight: 'Semi Bold' },
    body: { size: 16, line: 24, weight: 'Regular' },
    label: { size: 14, line: 20, weight: 'Medium' },
    caption: { size: 12, line: 16, weight: 'Regular' },
  },
};

import * as store from './store';
export declare function SwitchRow(props: {
    label: string;
    caption?: string;
    checked: boolean;
    onChange: (v: boolean) => void;
}): import("react").JSX.Element;
export declare function SelectRow(props: {
    label: string;
    caption?: string;
    value: string;
    options: Array<{
        value: string;
        label: string;
    }>;
    onChange: (v: string) => void;
}): import("react").JSX.Element;
export declare function SettingsView(props: {
    onChange?: (patch: Partial<store.WsCfg>) => void;
    onReset?: () => void;
}): import("react").JSX.Element;

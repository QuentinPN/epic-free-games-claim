// Small inline icons in the text colour, instead of emoji or text glyphs whose
// look differs per OS and font.
const PATHS = {
    warning: "M8 2.5 14.5 13.5h-13ZM8 6.5v3.2M8 11.6v.1",
    close: "M4 4l8 8M12 4l-8 8",
    chevronLeft: "M10 3.5 5.5 8l4.5 4.5",
    chevronRight: "M6 3.5 10.5 8 6 12.5",
} as const;

interface IconProps {
    name: keyof typeof PATHS;
    className?: string;
}

function Icon({name, className}: IconProps) {
    return (
        <svg className={className} width={12} height={12} viewBox="0 0 16 16" fill="none"
             stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round"
             aria-hidden="true" focusable="false">
            <path d={PATHS[name]}/>
        </svg>
    );
}

export default Icon;

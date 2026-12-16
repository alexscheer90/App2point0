import {useState} from "react";
import {Link} from "wouter";
import {FileText, ChartBar, Newspaper, Utensils, MoreHorizontal} from "lucide-react";
import MoreMenu from "./MoreMenu";

interface BottomNavProps {
	activeTab: string;
}

// Every top-level page that the More sheet leads to. Legal is reached from
// the sheet's support link, so it belongs here too.
const MORE_TABS = [
	"schools",
	"rivalries",
	"history",
	"championships",
	"beyond",
	"highlights",
	"sounds",
	"settings",
	"legal",
];

const BottomNav = ({activeTab}: BottomNavProps) => {
	const [moreMenuOpen, setMoreMenuOpen] = useState(false);

	return (
		<>
			{/* pad-safe-bottom lifts the tabs above the iPhone home bar. */}
			<nav className="bg-white px-2 pt-3 pb-[calc(0.75rem+var(--safe-bottom))] pad-safe-sides flex items-center justify-around border-t border-border sticky bottom-0 z-30">
				{/* News is the home screen, so it sits on the far left. */}
				<NavItem
					to="/news"
					icon={<Newspaper className="h-5 w-5" />}
					label="News"
					active={activeTab === "news"}
				/>
				<NavItem
					to="/scores"
					icon={<FileText className="h-5 w-5" />}
					label="Scores"
					active={activeTab === "scores"}
				/>
				<NavItem
					to="/standings"
					icon={<ChartBar className="h-5 w-5" />}
					label="Standings"
					active={activeTab === "standings"}
				/>
				<NavItem
					to="/eats"
					icon={<Utensils className="h-5 w-5" />}
					label="Eats"
					active={activeTab === "eats"}
				/>
				<button
					onClick={() => setMoreMenuOpen(true)}
					className={`flex flex-col items-center justify-center min-w-0 flex-1 max-w-16 ${
						MORE_TABS.includes(activeTab)
							? "text-macgreenDark"
							: "text-muted-foreground"
					}`}
				>
					<MoreHorizontal className="h-5 w-5" />
					<span className="text-[10px] mt-1 truncate max-w-full">More</span>
				</button>
			</nav>

			<MoreMenu open={moreMenuOpen} onOpenChange={setMoreMenuOpen} />
		</>
	);
};

interface NavItemProps {
	to: string;
	icon: React.ReactNode;
	label: string;
	active: boolean;
}

const NavItem = ({to, icon, label, active}: NavItemProps) => {
	return (
		<Link
			href={to}
			className={`flex flex-col items-center justify-center min-w-0 flex-1 max-w-16 ${
				active ? "text-macgreenDark" : "text-muted-foreground"
			}`}
		>
			{icon}
			<span className="text-[10px] mt-1 truncate max-w-full">{label}</span>
		</Link>
	);
};

export default BottomNav;

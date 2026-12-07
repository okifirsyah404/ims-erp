import type { LucideIcon } from 'lucide-react';

import {
	Stepper,
	StepperDescription,
	StepperIndicator,
	StepperItem,
	StepperTitle,
	StepperTrigger,
} from '@ims-erp/ui/components/stepper';

/** One step of a multi-step create dialog. */
export type TStepTrackerStep = {
	title: string;
	description?: string;
	icon?: LucideIcon;
};

/**
 * Progress tracker shared by every multi-step create dialog.
 *
 * @remarks
 * The dialogs navigate with `Next` / `Back`; the tracker only shows where the
 * user is and lets a completed step be reopened. Its titles must already be
 * translated by the caller.
 */
export function StepTracker({
	steps,
	current,
	onStepChange,
	className,
}: {
	steps: TStepTrackerStep[];
	current: number;
	onStepChange?: (step: number) => void;
	className?: string;
}) {
	return (
		<Stepper
			value={current}
			onValueChange={onStepChange}
			orientation='horizontal'
			className={className ? `w-full ${className}` : 'w-full'}
		>
			{steps.map((step, index) => (
				<StepperItem key={`${index}-${step.title}`} step={index} className='min-w-0'>
					<StepperTrigger>
						<StepperIndicator icon={step.icon} />
						<span className='flex min-w-0 flex-col gap-0.5 sm:items-center sm:text-center'>
							<StepperTitle>{step.title}</StepperTitle>
							{step.description ? (
								<StepperDescription>{step.description}</StepperDescription>
							) : null}
						</span>
					</StepperTrigger>
				</StepperItem>
			))}
		</Stepper>
	);
}

import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@ims-erp/ui/components/input-group';

/**
 * Password input with a show/hide toggle on the shared `InputGroup`
 * primitives. The toggle is a `type="button"`, so it never submits the form.
 */
export function PasswordInput(props: React.ComponentProps<'input'>) {
	const [visible, setVisible] = useState(false);
	const { t } = useTranslation('investor');

	return (
		<InputGroup>
			<InputGroupInput type={visible ? 'text' : 'password'} {...props} />
			<InputGroupAddon align='inline-end'>
				<InputGroupButton
					size='icon-xs'
					aria-label={visible ? t('password.hide') : t('password.show')}
					aria-pressed={visible}
					onClick={() => setVisible((v) => !v)}
				>
					{visible ? <EyeOff /> : <Eye />}
				</InputGroupButton>
			</InputGroupAddon>
		</InputGroup>
	);
}

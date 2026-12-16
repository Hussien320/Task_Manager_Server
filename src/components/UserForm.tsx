'use client';

import { useId, useState } from 'react';
import { Lock, Mail, User } from 'lucide-react';
import { api } from '@/lib/api';
import { createUserSchema } from '@/schemaValidations/schema';
import { ApiException } from '@/utils/exceptions/ApiException';
import Button from './ui/Button';
import FormError from './ui/FormError';
import Input from './ui/Input';

const fields = [
  { name: 'username', label: 'Username', type: 'text', icon: User },
  { name: 'email', label: 'Email', type: 'email', icon: Mail },
  { name: 'password', label: 'Password', type: 'password', icon: Lock },
  { name: 'confirmPassword', label: 'Confirm password', type: 'password', icon: Lock },
] as const;

type Errors = Partial<Record<typeof fields[number]['name'] | 'form', string>>;

function fieldErrors(issues: { path: PropertyKey[]; message: string }[]) {
  const errors: Errors = {};
  for (const issue of issues) {
    const field = fields.find(f => f.name === issue.path[0]);
    errors[field?.name ?? 'form'] ??= issue.message;
  }
  return errors;
}

export default function UserForm({ onCreated }: { onCreated?: () => void }) {
  const id = useId();
  const [errors, setErrors] = useState<Errors>({});
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: React.SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const parsed = createUserSchema.safeParse({
      username: data.get('username'),
      email: data.get('email'),
      password: data.get('password'),
    });
    setSuccess('');
    const issues = parsed.success ? {} : fieldErrors(parsed.error.issues);
    if (data.get('password') !== data.get('confirmPassword')) {
      issues.confirmPassword = 'Passwords do not match';
    }
    setErrors(issues);
    if (!parsed.success || issues.confirmPassword) return;

    setLoading(true);
    try {
      const response = await api.users.add(parsed.data);
      form.reset();
      setSuccess(response.data.name + ' added successfully.');
    } catch (error) {
      if (error instanceof ApiException) {
        if (error.errorType === 'ItemExists') setErrors({ email: error.message });
        else if (error.errors?.length) setErrors(fieldErrors(error.errors));
        else setErrors({ form: error.message });
      } else {
        setErrors({ form: 'Could not confirm employee creation. Check the user list before retrying.' });
      }
      return;
    } finally {
      setLoading(false);
    }
    onCreated?.();
  }

  return (
    <form noValidate onSubmit={handleSubmit} className="space-y-4">
      {fields.map(({ name, label, type, icon }) => {
        const inputId = id + name;
        return (
          <div key={name}>
            <label htmlFor={inputId} className="mb-1 block text-sm text-gray-200">{label}</label>
            <Input
              id={inputId}
              name={name}
              type={type}
              icon={icon}
              required
              togglePassword={type === 'password'}
              autoComplete={type === 'password' ? 'new-password' : name}
              disabled={loading}
              aria-invalid={!!errors[name]}
              aria-describedby={errors[name] ? inputId + '-error' : undefined}
              onChange={() => {
                setSuccess('');
                setErrors(previous => ({
                  ...previous, form: undefined, [name]: undefined,
                  ...(name === 'password' && { confirmPassword: undefined }),
                }));
              }}
            />
            {errors[name] && (
              <p id={inputId + '-error'} role="alert" className="-mt-4 text-sm text-red-400">
                {errors[name]}
              </p>
            )}
          </div>
        );
      })}
      {errors.form && <div role="alert"><FormError message={errors.form} /></div>}
      {success && <p role="status" className="text-sm text-green-400">{success}</p>}
      <Button type="submit" fullWidth isLoading={loading} disabled={loading}>
        {loading ? 'Creating...' : 'Create Employee'}
      </Button>
    </form>
  );
}

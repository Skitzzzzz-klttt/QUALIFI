import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, BriefcaseBusiness, ChartNoAxesColumnIncreasing, GraduationCap, Route, Mail, Phone, MapPin, Eye, EyeOff } from 'lucide-react';
import { api } from '../api.js';
import { ForgotPassword } from './ForgotPassword.jsx';

const tools = [
  [BriefcaseBusiness, 'Job Matching', 'Find roles that match the skills you already have.', 'jobs'],
  [ChartNoAxesColumnIncreasing, 'Skill Analysis', 'Compare your skills with a job’s requirements.', 'matching'],
  [GraduationCap, 'Course Recommendations', 'Find courses that teach the skills you’re missing.', 'learning'],
  [Route, 'Learning Roadmap', 'Plan your next course and track what you finish.', 'history']
];
const benefits = [
  ['Find Relevant Opportunities', 'Spend less time searching through unsuitable roles and focus on jobs that fit your profile.'],
  ['Recognise Your Skill Gaps', 'See which requirements you already meet and which skills need more practice.'],
  ['Improve Your Qualifications', 'Choose a learning resource for a specific gap and track your progress.']
];

const logo = <a className="brand" href="#/home">QUALIFI</a>;
const email = import.meta.env.VITE_CONTACT_EMAIL;
const phone = import.meta.env.VITE_CONTACT_PHONE;
const location = import.meta.env.VITE_CONTACT_LOCATION;
function Menu({ member, page }) {
  return <nav aria-label="Main" className="public-nav">
    {logo}
    <div className="menu-pages">{['Home', 'About', 'Contact'].map(label =>
      <a key={label} aria-current={label.toLowerCase() === page ? 'page' : undefined}
        href={'#/' + label.toLowerCase()}>{label}</a>)}</div>
    <div className="menu-user">
      {!member && <a href="#/login">Log in</a>}
      <a className="btn" href={member ? '#/dashboard' : '#/signup'}>{member ? 'Dashboard' : 'Sign Up'}</a>
    </div>
  </nav>;
}
function Footer() {
  return <footer><div>{logo}<p>Job matching and skill development</p></div>
    <div><strong>Contact</strong><a href="#/contact"><Mail size={17} />{email || 'Get in touch'}</a>
      {phone && <p><Phone size={17} />{phone}</p>}{location && <p><MapPin size={17} />{location}</p>}</div>
    <div><strong>About QUALIFI</strong><a href="#/home">Home</a><a href="#/about">About</a><a href="#/contact">Contact</a></div>
  </footer>;
}

function Home({ member }) {
  const homeRef = useRef(null);
  useEffect(() => {
    if (!('IntersectionObserver' in window) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const elements = [...homeRef.current.querySelectorAll('[data-reveal]')];
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.remove('reveal-pending');
        observer.unobserve(entry.target);
      }
    }, { threshold: 0.12 });
    for (const element of elements) {
      if (element.getBoundingClientRect().top > window.innerHeight) {
        element.classList.add('reveal-pending');
        observer.observe(element);
      }
    }
    return () => {
      observer.disconnect();
      elements.forEach(element => element.classList.remove('reveal-pending'));
    };
  }, []);
  return <div className="home-page" ref={homeRef}>
      <Menu member={member} page="home" />
    <div className="home-hero">
      <div className="hero-copy">
        <span className="hero-eyebrow">Job matching &amp; skill development</span>
        <h1>Find your fit.<br /><span>Build your skills.</span></h1>
        <p>Build job-ready skills, explore learning resources and find roles where you can thrive.</p>
        <div className="actions">
          <a className="btn primary" href={member ? '#/jobs' : '#/signup'}>{member ? 'Explore jobs' : 'Get started'} <ArrowRight size={17} /></a>
          <a className="btn" href="#/about">Learn More</a>
        </div>
      </div>
      <div className="hero-photo">
        <img src="/photos/handshake.jpg" alt="Two professionals shaking hands in an office" fetchPriority="high" />
      </div>
    </div>
    <div className="wrap">
      <div className="steps" data-reveal>{['Discover Employment Opportunities', 'Understand Your Skill Gaps', 'Build Your Qualifications'].map((title, i) =>
        <a key={title} href={'#/' + ['jobs', 'matching', 'learning'][i]}><strong>0{i + 1}</strong>{title}</a>)}</div>
      <div className="intro split-photo" data-reveal>
        <img src="/photos/contact.jpg" loading="lazy" decoding="async" alt="A team working together around a table of laptops" />
        <div><h2>What Is QUALIFI?</h2>
          <p>QUALIFI helps you find opportunities and understand what employers expect. Compare your profile with a job listing, spot the skills you need and find courses to help you build them.</p>
          <a href="#/about" className="round" aria-label="About Qualifi"><ArrowRight /></a>
        </div>
      </div>
      <div className="tool-heading" data-reveal><h2>QUALIFI Tools</h2><p>Explore the tools designed to support your career development.</p></div>
      <div className="public-tools" data-reveal>{tools.map(([Icon, title, description, route]) =>
        <a href={'#/' + route} key={title}>
          <span className="tool-icon"><Icon size={54} strokeWidth={2.3} /></span>
          <div><h3>{title}</h3><p>{description}</p></div><span className="round"><ArrowRight /></span>
        </a>)}</div>
      <div className="career-photos" data-reveal>
        <figure><img src="/photos/desk.jpg" loading="lazy" decoding="async" alt="A modern workplace with glass meeting rooms" />
          <figcaption>Explore workplaces and opportunities</figcaption></figure>
        <figure><img src="/photos/developer.jpg" loading="lazy" decoding="async" alt="Programming code on a screen" />
          <figcaption>Develop skills through learning</figcaption></figure>
      </div>
      <div className="benefits" data-reveal><h2>Why Choose QUALIFI?</h2><p>Make more informed decisions about your next career move.</p>
        {benefits.map(([title, text], i) => <div key={title}><strong>0{i + 1}</strong><div><h3>{title}</h3><p>{text}</p></div></div>)}
      </div>
    </div>
  </div>;
}

function About({ member }) {
  return <>
    <Menu page="about" member={member} />
    <div className="wrap about">
      <div><span>About</span><h1><mark>Bridging</mark> the Gap Between Skills and Opportunities</h1>
        <p>Discover suitable roles, compare your profile with employer requirements and decide what to learn next.</p></div>
      <div><h2>The <mark>Problem</mark><br />We’re Solving</h2><p>When you read a job description, it can be hard to tell which skills matter most. Even when you know what you’re missing, finding the right course takes time.</p></div>
      <div><p>QUALIFI compares the skills you report with required and preferred skills for each role. It shows why a course was suggested, so you can focus on a specific gap.</p><h2>Our Solution<br /><mark>QUALIFI</mark></h2></div>
      <div className="split-photo"><img src="/photos/mission.jpg" alt="A light bulb held in a hand" />
        <div><h2>The <mark>Mission</mark></h2><p>Help job seekers turn an opportunity they care about into a practical learning plan.</p>
          <a className="btn primary" href={member ? '#/jobs' : '#/signup'}>{member ? 'Explore jobs' : 'Create an account'}</a></div></div>
    </div>
  </>;
}

function Contact({ member }) {
  const [draft, setDraft] = useState('');
  function compose(event) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const body = [data.get('message'), '', data.get('first') + ' ' + data.get('last'), data.get('email'), data.get('phone')].join('\n');
    setDraft(body);
    if (email) window.location.href = 'mailto:' + email + '?subject=Qualifi%20enquiry&body=' + encodeURIComponent(body);
  }
  return <>
    <div className="contact-top">
      <Menu member={member} page="contact" />
      <div className="wrap contact-links">
        <div><h1>Contact Us</h1><p>Questions about courses or skill matching? Prepare a message for the QUALIFI team.</p></div>
        {[[Mail, 'Email', email || 'Use the form below'], [Phone, 'Phone number', phone || 'Unavailable'], [MapPin, 'Location', location || 'Online']].map(([Icon, name, value]) =>
          <div className="contact-card" key={name}><Icon size={52} /><h3>{name}</h3><p>{value}</p></div>)}
      </div>
    </div>
    <div className="wrap contact-body">
      <form onSubmit={compose} onChange={() => setDraft('')} className="form-grid">
        <label>First name<input name="first" autoComplete="given-name" required /></label>
        <label>Last name<input name="last" autoComplete="family-name" required /></label>
        <label>Email<input name="email" type="email" autoComplete="email" required /></label>
        <label>Phone number (optional)<input name="phone" type="tel" autoComplete="tel" /></label>
        <label className="wide">Your message<textarea name="message" rows="5" required maxLength="1500" /></label>
        <p className="wide">{email ? 'Review and send the draft in your email app.' : 'A team email hasn’t been set up yet. You can prepare a draft and copy it here.'}</p>
        <button className="primary">{email ? 'Open email draft' : 'Prepare draft'}</button>
        {draft && <label className="wide">Message draft · unsent<textarea readOnly rows="6" value={draft} onFocus={e => e.target.select()} /></label>}
      </form>
      <div><h2>Get In Touch!</h2><p>Share your feedback, questions or ideas.</p>
        <img src="/photos/contact.jpg" alt="Colleagues working together" /></div>
    </div>
  </>;
}

function VerifyEmail({ email, destination, onBack }) {
  const [message, setMessage] = useState('Enter the six-digit code from QUALIFI. Check your spam folder if it’s missing.');
  const [verified, setVerified] = useState(false);
  const [pending, setPending] = useState(false);
  async function verify(event) {
    event.preventDefault();
    const code = new FormData(event.currentTarget).get('code');
    setPending(true);
    try {
      await api('/auth/verify-email', 'POST', { email, code });
      setVerified(true);
      setMessage('Email verified. You can now log in.');
    } catch (error) { setMessage(error.message); }
    finally { setPending(false); }
  }
  async function resend() {
    setPending(true);
    try {
      await api('/auth/resend-verification', 'POST', { email });
      setMessage('If verification is needed, a code will be sent. Please wait a minute before requesting another.');
    } catch (error) { setMessage(error.message); }
    finally { setPending(false); }
  }
  return <div className="account">
    <div className="account-top">{logo}</div>
    <div className="account-title"><h1>Verify your email</h1></div>
    <div className="form-grid" style={{ maxWidth: 450, margin: '40px auto', padding: 16 }}>
      <p className="wide">Email address {email}</p>
      <p className="wide" role="status">{message}</p>
      {!verified && <form className="form-grid wide" onSubmit={verify}>
        <label className="wide">Verification code
          <input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required />
        </label>
        <button className="primary wide" disabled={pending}>Verify email</button>
        <button type="button" className="wide" disabled={pending} onClick={resend}>Resend code</button>
      </form>}
      <a className="btn wide" href={'#/login' + destination} onClick={onBack}>Back to Log In</a>
    </div>
  </div>;
}

function Account({ signup, finish, destination, local }) {
  const [visible, setVisible] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [verificationEmail, setVerificationEmail] = useState('');
  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const login = { email: form.get('email').trim(), password: form.get('password') };
    const displayName = signup && [form.get('first').trim(), form.get('last').trim()].join(' ');
    if (signup && (!form.get('first').trim() || !form.get('last').trim() || displayName.length > 100)) {
      return setError('Enter both names using at most 100 characters in total.');
    }
    setPending(true);
    setError('');
    let created = false;
    try {
      if (signup) {
        const registration = await api('/auth/register', 'POST', { ...login, displayName });
        created = true;
        if (registration.verificationRequired) {
          setVerificationEmail(login.email);
          return;
        }
      }
      const { profile } = await api('/auth/login', 'POST', login);
      finish(profile);
    } catch (e) {
      if (e.code === 'EMAIL_VERIFICATION_REQUIRED') setVerificationEmail(login.email);
      else setError(created ? 'Account created. Please log in to continue.' : e.message);
    } finally { setPending(false); }
  }
  // Returning users are already on #/login, so changing the hash alone won't reset this form.
  if (verificationEmail) return <VerifyEmail email={verificationEmail} destination={destination}
    onBack={() => setVerificationEmail('')} />;
  return <div className="account">
    <div className="account-top">{logo}<a className="btn" href={'#/' + (signup ? 'login' : 'signup') + destination}>
      {signup ? 'Already a member? Log in' : 'New to QUALIFI? Sign up'}</a></div>
    <div className="account-title"><h1>{signup ? 'Create Your QUALIFI Account' : 'Log In to QUALIFI'}</h1><p>Job Matching &amp; Skill Development</p></div>
    <div className="account-grid">
      <img src="/photos/signup.jpg" alt="Professional adjusting a suit jacket" />
      <div className="account-slogan"><p>Build Skills.<br />Find Your Fit.</p><p>Find roles,<br />built for you.</p></div>
      <form className="form-grid" onSubmit={submit}>
        {signup && <><label>First Name<input name="first" autoComplete="given-name" placeholder="First name" required maxLength="99" /></label>
          <label>Last Name<input name="last" autoComplete="family-name" placeholder="Last name" required maxLength="99" /></label></>}
        <label className="wide">Email Address<input name="email" type="email" autoComplete="username" placeholder="you@example.com" required maxLength="254" /></label>
        <div className="field wide"><label htmlFor="account-password">Password</label><span className="password">
          <input id="account-password" name="password" type={visible ? 'text' : 'password'} autoComplete={signup ? 'new-password' : 'current-password'}
            placeholder={signup ? '15–128 characters' : 'Your password'} required minLength={15} maxLength={128} />
          <button type="button" aria-label={visible ? 'Hide password' : 'Show password'} onClick={() => setVisible(!visible)}>{visible ? <EyeOff /> : <Eye />}</button>
        </span></div>
        {error && <p role="alert" className="wide">{error}</p>}
        <button className="primary wide" disabled={pending}>{pending ? 'Please wait…' : signup ? 'Create Account' : 'Log In'}</button>
        {!signup && <a className="btn wide" href={'#/forgot-password' + destination}>Forgot password?</a>}
        {local && <small className="wide">Local demo · Use fictional profile details and a unique test password. If email verification is on, use an inbox you control. Data clears when the server stops.</small>}
      </form>
    </div>
  </div>;
}

export function Public({ page, member, ...props }) {
  if (page === 'forgot-password') return <ForgotPassword destination={props.destination} />;

  return <div className="public-site">
    {['signup', 'login'].includes(page) ? <Account key={page} signup={page === 'signup'} {...props} /> : <>
      {page === 'about' ? <About member={member} /> : page === 'contact' ? <Contact member={member} /> : <Home member={member} />}
      <Footer />
    </>}
  </div>;
}

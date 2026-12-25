import { createContext, useContext } from 'react';

export const TaskReviewsContext = createContext(null);
export const useTaskReviews = () => useContext(TaskReviewsContext);

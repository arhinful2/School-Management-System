from django import forms
from .models import Course, FeeInvoice, Grade, Student, Teacher


class StudentForm(forms.ModelForm):
    class Meta:
        model = Student
        fields = [
            "first_name",
            "last_name",
            "email",
            "phone",
            "date_of_birth",
            "grade_level",
            "section",
            "guardian_name",
            "guardian_phone",
            "status",
        ]


class TeacherForm(forms.ModelForm):
    class Meta:
        model = Teacher
        fields = [
            "first_name",
            "last_name",
            "email",
            "phone",
            "department",
            "qualification",
            "hire_date",
            "status",
        ]


class CourseForm(forms.ModelForm):
    class Meta:
        model = Course
        fields = [
            "course_code",
            "title",
            "department",
            "grade_level",
            "teacher",
            "room",
            "schedule",
            "capacity",
        ]


class GradeForm(forms.ModelForm):
    class Meta:
        model = Grade
        fields = ["student", "course", "assessment_name", "term", "score", "max_score"]


class FeeInvoiceForm(forms.ModelForm):
    class Meta:
        model = FeeInvoice
        fields = ["student", "description", "amount", "due_date", "status"]
